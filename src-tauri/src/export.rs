//! Export pipeline. The frontend renders every output frame and streams the raw
//! RGBA pixels here; FFmpeg encodes them and mixes the audio straight from the
//! source files.

use std::io::{Read, Write};
use std::process::{Child, Stdio};
use std::sync::mpsc::{sync_channel, SyncSender};
use std::sync::Mutex;
use std::thread::JoinHandle;

use serde::Deserialize;
use tauri::ipc::{InvokeBody, Request};
use tauri::{AppHandle, Manager, State};

use crate::ffmpeg;
use crate::media::{rate_args, Quality, RateControl, FILTER_PREROLL};

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AudioSegment {
    pub path: String,
    /// Offset into the source file, seconds.
    pub source_in: f64,
    pub duration: f64,
    /// Position on the output timeline, seconds.
    pub start: f64,
    /// Linear gain.
    pub volume: f64,
    /// Time-varying gain (keyframes, fades) as an FFmpeg expression of `t`; overrides `volume`.
    #[serde(default)]
    pub volume_expr: Option<String>,
    /// Index into `ExportJob::buses` (the track this clip plays on).
    #[serde(default)]
    pub bus: usize,
    /// Extra filters for this clip alone (its pan), applied after the volume.
    #[serde(default)]
    pub filter: Option<String>,
    /// Playback speed: `duration` is on the timeline, `speed` times as much source is read.
    #[serde(default)]
    pub speed: Option<f64>,
    /// Filters on the source sound before anything else (noise reduction); run with a
    /// pre-roll, exactly as the preview decodes it.
    #[serde(default)]
    pub denoise: Option<String>,
    /// Pitch shift in semitones, the length unchanged.
    #[serde(default)]
    pub pitch: Option<f64>,
    /// With a pitch shift: keep the voice's character (formants) instead of the chipmunk effect.
    #[serde(default)]
    pub formant: bool,
}

impl AudioSegment {
    fn speed(&self) -> f64 {
        self.speed.filter(|s| s.is_finite() && *s > 0.0).unwrap_or(1.0)
    }

    fn denoise(&self) -> Option<&str> {
        self.denoise.as_deref().map(str::trim).filter(|f| !f.is_empty())
    }

    /// Source decoded ahead of the segment for its filters to settle.
    fn preroll(&self) -> f64 {
        if self.denoise().is_some() { FILTER_PREROLL.min(self.source_in.max(0.0)) } else { 0.0 }
    }
}

/// Graphs longer than this go to FFmpeg in a file (Windows limits a command line to 32 767 characters).
const LONG_GRAPH: usize = 6000;

/// `-filter_complex <graph>`, or the graph written to a temporary file for a long one.
pub fn graph_args(graph: &str) -> Vec<String> {
    if graph.len() <= LONG_GRAPH {
        return vec!["-filter_complex".into(), graph.into()];
    }
    static N: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
    let n = N.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let path = std::env::temp_dir().join(format!("videoedit-graph-{}-{n}.txt", std::process::id()));
    match std::fs::write(&path, graph) {
        Ok(()) => vec!["-filter_complex_script".into(), path.to_string_lossy().into_owned()],
        Err(_) => vec!["-filter_complex".into(), graph.into()],
    }
}

/// Whether this FFmpeg has the Rubber Band filter (better time-stretching and pitch-shifting).
fn has_rubberband() -> bool {
    static HAS: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
    *HAS.get_or_init(|| {
        let mut cmd = ffmpeg::ffmpeg();
        cmd.args(["-hide_banner", "-filters"]);
        cmd.output().map(|o| String::from_utf8_lossy(&o.stdout).contains(" rubberband ")).unwrap_or(false)
    })
}

/// Speed change and pitch shift (semitones) of 48 kHz sound, then a comma; empty when neither.
/// Speed alone keeps the pitch (`atempo`); a pitch shift keeps the length.
pub fn stretch_filter(speed: f64, semitones: f64, formant: bool) -> String {
    stretch_filter_with(speed, semitones, formant, has_rubberband())
}

fn stretch_filter_with(speed: f64, semitones: f64, formant: bool, rubberband: bool) -> String {
    if semitones.abs() < 1e-6 || !semitones.is_finite() {
        return tempo_filter(speed);
    }
    let ratio = 2f64.powf(semitones.clamp(-24.0, 24.0) / 12.0);
    if rubberband {
        return format!(
            "rubberband=tempo={speed:.6}:pitch={ratio:.6}{},",
            if formant { ":formant=preserved" } else { "" }
        );
    }
    // Played back faster (higher), then stretched back to length.
    format!("asetrate={:.3},aresample=48000,{}", 48000.0 * ratio, tempo_filter(speed / ratio))
}

/// `atempo` stages (each 0.5–2×) changing speed without changing pitch, then a comma; empty at 1×.
pub fn tempo_filter(speed: f64) -> String {
    if (speed - 1.0).abs() < 1e-6 {
        return String::new();
    }
    let mut left = speed;
    let mut out = String::new();
    while left > 2.0 + 1e-9 {
        out.push_str("atempo=2,");
        left /= 2.0;
    }
    while left < 0.5 - 1e-9 {
        out.push_str("atempo=0.5,");
        left /= 0.5;
    }
    out.push_str(&format!("atempo={left:.6},"));
    out
}

/// The `volume` filter for a segment. Expressions are quoted so their commas
/// do not split the filter graph.
fn volume_filter(s: &AudioSegment) -> String {
    match &s.volume_expr {
        Some(expr) => format!("volume='{}':eval=frame", expr.replace('\'', "")),
        None => format!("volume={:.6}", s.volume),
    }
}

/// Length of the tiny fade at both ends of every clip. A cut lands mid-waveform,
/// and without it the jump is heard as a click.
const DECLICK: f64 = 0.005;

/// Trims a segment to its exact length and fades its very edges in and out.
fn edge_filter(s: &AudioSegment) -> String {
    let d = DECLICK.min(s.duration / 4.0);
    format!(
        "atrim=duration={:.6},asetpts=PTS-STARTPTS,afade=t=in:d={d:.6},afade=t=out:st={:.6}:d={d:.6}",
        s.duration,
        (s.duration - d).max(0.0)
    )
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ExportJob {
    pub output: String,
    pub width: u32,
    pub height: u32,
    pub fps_num: u32,
    pub fps_den: u32,
    pub duration: f64,
    pub encoder: String,
    pub quality: String,
    /// Target video bitrate in kbit/s; when set it replaces the quality level.
    #[serde(default)]
    pub video_bitrate: Option<u32>,
    pub audio_bitrate: u32,
    /// Frames arrive bottom-up (WebGL readPixels) and must be flipped.
    #[serde(default)]
    pub flip_vertical: bool,
    /// "rgba" (default) or "yuv420p" (already converted on the GPU, top-down).
    #[serde(default)]
    pub input_format: Option<String>,
    /// 1 writes a single-channel (mono) audio track; anything else stereo.
    #[serde(default)]
    pub audio_channels: u32,
    pub audio: Vec<AudioSegment>,
    /// FFmpeg filter chain per track bus (EQ, compressor, pan); empty = none.
    #[serde(default)]
    pub buses: Vec<String>,
    /// FFmpeg filter chain on the master bus; empty = none.
    #[serde(default)]
    pub master: String,
}

struct Session {
    child: Child,
    frames: Option<SyncSender<Vec<u8>>>,
    writer: Option<JoinHandle<Result<(), String>>>,
    stderr: Option<JoinHandle<String>>,
    frame_size: usize,
    output: String,
}

#[derive(Default)]
pub struct ExportState(Mutex<Option<Session>>);

fn push(args: &mut Vec<String>, items: &[&str]) {
    args.extend(items.iter().map(|s| s.to_string()));
}

/// FFmpeg inputs for a job's sound, numbered from `base`, and the filter graph that
/// mixes them (clips → track buses → master) into `[aout]`.
fn audio_part(job: &ExportJob, base: usize) -> (Vec<String>, String) {
    let mut args = Vec::new();
    let mut graph = String::new();
    let segments: Vec<&AudioSegment> = job.audio.iter().filter(|s| s.duration > 0.0).collect();
    for s in &segments {
        let pre = s.preroll();
        push(&mut args, &[
            "-ss",
            &format!("{:.6}", s.source_in - pre),
            "-t",
            &format!("{:.6}", s.duration * s.speed() + pre),
            "-i",
            &s.path,
        ]);
    }
    if segments.is_empty() {
        push(&mut args, &[
            "-f",
            "lavfi",
            "-t",
            &format!("{:.6}", job.duration),
            "-i",
            "anullsrc=r=48000:cl=stereo",
        ]);
    }

    if segments.is_empty() {
        graph.push_str(&format!("[{base}:a]anull[aout]"));
    } else {
        // Clips → their track bus (mixed, then EQ/compressor/pan) → master.
        let mut by_bus: std::collections::BTreeMap<usize, Vec<usize>> = Default::default();
        for (i, s) in segments.iter().enumerate() {
            // Delay in samples: milliseconds would leave gaps or overlaps of up to half a millisecond at cuts.
            let delay = (s.start * 48000.0).round().max(0.0) as u64;
            graph.push_str(&format!(
                "{}[{}:a]aresample=48000,aformat=channel_layouts=stereo,{}{}{},{}{},adelay={}S:all=1[a{}]",
                if i == 0 { "" } else { ";" },
                i + base,
                s.denoise().map(|f| format!("{f},atrim=start={:.6},asetpts=PTS-STARTPTS,", s.preroll())).unwrap_or_default(),
                stretch_filter(s.speed(), s.pitch.unwrap_or(0.0), s.formant),
                edge_filter(s),
                volume_filter(s),
                s.filter.as_deref().filter(|f| !f.trim().is_empty()).map(|f| format!(",{}", f.trim())).unwrap_or_default(),
                delay,
                i
            ));
            by_bus.entry(s.bus).or_default().push(i);
        }
        let mut bus_outputs = String::new();
        for (bus, inputs) in &by_bus {
            let labels: String = inputs.iter().map(|i| format!("[a{i}]")).collect();
            let mix = if inputs.len() > 1 {
                format!("amix=inputs={}:normalize=0:dropout_transition=0", inputs.len())
            } else {
                "anull".to_string()
            };
            let chain = job.buses.get(*bus).map(|c| c.trim()).unwrap_or("");
            let filters = if chain.is_empty() { mix } else { format!("{mix},{chain}") };
            graph.push_str(&format!(";{labels}{filters}[b{bus}]"));
            bus_outputs.push_str(&format!("[b{bus}]"));
        }
        let master = if job.master.trim().is_empty() { String::new() } else { format!(",{}", job.master.trim()) };
        graph.push_str(&format!(
            ";{bus_outputs}amix=inputs={}:normalize=0:dropout_transition=0{master},apad,atrim=0:{:.6}[aout]",
            by_bus.len(),
            job.duration
        ));
    }
    (args, graph)
}

/// Builds the full FFmpeg argument list for a job. Input 0 is the raw video pipe.
pub fn build_args(job: &ExportJob) -> Vec<String> {
    let yuv_input = job.input_format.as_deref() == Some("yuv420p");
    let mut a: Vec<String> = Vec::new();
    let mut push = |items: &[&str]| a.extend(items.iter().map(|s| s.to_string()));
    push(&["-hide_banner", "-loglevel", "error", "-y"]);
    push(&[
        "-f",
        "rawvideo",
        "-pix_fmt",
        if yuv_input { "yuv420p" } else { "rgba" },
        "-s",
        &format!("{}x{}", job.width, job.height),
        "-framerate",
        &format!("{}/{}", job.fps_num, job.fps_den),
        "-i",
        "pipe:0",
    ]);

    let (inputs, audio_graph) = audio_part(job, 1);
    a.extend(inputs);

    let pix_fmt = if job.encoder.ends_with("_qsv") { "nv12" } else { "yuv420p" };
    let mut graph = if yuv_input {
        // Converted and flipped on the GPU already; QSV still wants NV12 (a cheap reshuffle).
        format!("[0:v]setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv,format={pix_fmt}[vout]")
    } else {
        let flip = if job.flip_vertical { "vflip," } else { "" };
        format!("[0:v]{flip}scale=out_color_matrix=bt709:out_range=tv,format={pix_fmt}[vout]")
    };
    graph.push(';');
    graph.push_str(&audio_graph);
    a.extend(graph_args(&graph));
    let mut push = |items: &[&str]| a.extend(items.iter().map(|s| s.to_string()));
    push(&["-map", "[vout]", "-map", "[aout]"]);

    push(&["-c:v", &job.encoder]);
    let rc = match job.video_bitrate {
        Some(kbps) if kbps > 0 => RateControl::Bitrate(kbps),
        _ => RateControl::Quality(Quality::parse(&job.quality)),
    };
    a.extend(rate_args(&job.encoder, rc));
    let mut push = |items: &[&str]| a.extend(items.iter().map(|s| s.to_string()));
    push(&[
        "-colorspace",
        "bt709",
        "-color_primaries",
        "bt709",
        "-color_trc",
        "bt709",
        "-color_range",
        "tv",
        "-ac",
        if job.audio_channels == 1 { "1" } else { "2" },
        "-c:a",
        "aac",
        "-b:a",
        &format!("{}k", job.audio_bitrate.clamp(64, 512)),
        "-movflags",
        "+faststart",
        "-t",
        &format!("{:.6}", job.duration),
        &job.output,
    ]);
    a
}

/// `loudnorm` summary values from a measuring pass (FFmpeg prints them as JSON).
fn loudnorm_values(stderr: &str) -> Option<[f64; 5]> {
    let json = &stderr[stderr.rfind('{')?..=stderr.rfind('}')?];
    let v: serde_json::Value = serde_json::from_str(json).ok()?;
    let num = |k: &str| v.get(k)?.as_str()?.trim().parse::<f64>().ok().filter(|x| x.is_finite());
    Some([num("input_i")?, num("input_tp")?, num("input_lra")?, num("input_thresh")?, num("target_offset")?])
}

/// Filter bringing the job's mix to `target` LUFS integrated, from its measured loudness
/// (two-pass `loudnorm`, linear: the mix keeps its dynamics). Empty for a silent mix.
pub fn loudness_filter_for(target: f64, values: Option<[f64; 5]>) -> String {
    match values {
        Some([i, tp, lra, thresh, offset]) if i > -70.0 => format!(
            "loudnorm=I={target}:TP=-1.5:LRA=11:measured_I={i}:measured_TP={tp}:measured_LRA={lra}:measured_thresh={thresh}:offset={offset}:linear=true,aresample=48000"
        ),
        _ => String::new(),
    }
}

/// Measures the loudness of a job's mix and returns the master filter that brings it to `target` LUFS.
#[tauri::command]
pub async fn loudness_filter(job: ExportJob, target: f64) -> Result<String, String> {
    let target = target.clamp(-40.0, -5.0);
    tauri::async_runtime::spawn_blocking(move || {
        let (inputs, graph) = audio_part(&job, 0);
        let mut cmd = ffmpeg::ffmpeg();
        cmd.args(["-hide_banner", "-nostats", "-loglevel", "info"])
            .args(inputs)
            .args(graph_args(&format!("{graph};[aout]loudnorm=I={target}:TP=-1.5:LRA=11:print_format=json[an]")))
            .args([
                "-map",
                "[an]",
                "-f",
                "null",
                "-",
            ]);
        let out = cmd.output().map_err(|e| format!("failed to start ffmpeg: {e}"))?;
        let stderr = String::from_utf8_lossy(&out.stderr);
        if !out.status.success() {
            return Err(format!("loudness measurement failed: {}", ffmpeg::stderr_tail(&out.stderr)));
        }
        Ok(loudness_filter_for(target, loudnorm_values(&stderr)))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn export_start(job: ExportJob, state: State<'_, ExportState>) -> Result<(), String> {
    let mut guard = state.0.lock().map_err(|e| e.to_string())?;
    if guard.is_some() {
        return Err("an export is already running".into());
    }
    if job.width == 0 || job.height == 0 || job.width % 2 != 0 || job.height % 2 != 0 {
        return Err("output width and height must be even, non-zero numbers".into());
    }

    let mut cmd = ffmpeg::ffmpeg();
    cmd.args(build_args(&job))
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped());
    let mut child = cmd.spawn().map_err(|e| format!("failed to start ffmpeg: {e}"))?;

    let mut stdin = child.stdin.take().ok_or("ffmpeg stdin unavailable")?;
    let mut stderr = child.stderr.take().ok_or("ffmpeg stderr unavailable")?;

    // A small bounded queue gives the renderer back-pressure without stalling IPC.
    let (tx, rx) = sync_channel::<Vec<u8>>(4);
    let writer = std::thread::spawn(move || -> Result<(), String> {
        for frame in rx {
            stdin.write_all(&frame).map_err(|e| e.to_string())?;
        }
        stdin.flush().map_err(|e| e.to_string())
    });
    let stderr_reader = std::thread::spawn(move || {
        let mut buf = Vec::new();
        let _ = stderr.read_to_end(&mut buf);
        ffmpeg::stderr_tail(&buf)
    });

    *guard = Some(Session {
        child,
        frames: Some(tx),
        writer: Some(writer),
        stderr: Some(stderr_reader),
        // yuv420p is 1.5 bytes per pixel, RGBA 4.
        frame_size: if job.input_format.as_deref() == Some("yuv420p") { (job.width * job.height * 3 / 2) as usize } else { (job.width * job.height * 4) as usize },
        output: job.output,
    });
    Ok(())
}

/// The running session's frame queue, after checking a frame of `len` bytes fits it.
fn frame_sender(state: &ExportState, len: usize) -> Result<SyncSender<Vec<u8>>, String> {
    let guard = state.0.lock().map_err(|e| e.to_string())?;
    let session = guard.as_ref().ok_or("no export is running")?;
    if len != session.frame_size {
        return Err(format!("frame has {len} bytes, expected {}", session.frame_size));
    }
    session.frames.clone().ok_or_else(|| "export is finishing".into())
}

/// Queues a frame from the WebSocket transport, blocking while FFmpeg catches up.
pub fn push_frame(state: &ExportState, frame: Vec<u8>) -> Result<(), String> {
    frame_sender(state, frame.len())?
        .send(frame)
        .map_err(|_| "ffmpeg stopped".to_string())
}

/// Receives one RGBA frame as a raw IPC body. Slower fallback for the WebSocket transport.
#[tauri::command]
pub async fn export_frame(
    app: AppHandle,
    request: Request<'_>,
    state: State<'_, ExportState>,
) -> Result<(), String> {
    let InvokeBody::Raw(data) = request.body() else {
        return Err("expected raw frame bytes".into());
    };
    let tx = frame_sender(&state, data.len())?;
    let frame = data.clone();
    let sent = tauri::async_runtime::spawn_blocking(move || tx.send(frame))
        .await
        .map_err(|e| e.to_string())?;
    if sent.is_err() {
        // The writer stopped, so FFmpeg exited early; report why.
        let result = finish_blocking(app, false).await;
        return Err(result.err().unwrap_or_else(|| "ffmpeg stopped".into()));
    }
    Ok(())
}

fn finish_session(state: &ExportState, kill: bool) -> Result<String, String> {
    let mut session = {
        let mut guard = state.0.lock().map_err(|e| e.to_string())?;
        guard.take().ok_or("no export is running")?
    };
    if kill {
        let _ = session.child.kill();
    }
    drop(session.frames.take());
    let write_result = session
        .writer
        .take()
        .map(|w| w.join().unwrap_or_else(|_| Err("writer thread panicked".into())))
        .unwrap_or(Ok(()));
    let status = session.child.wait().map_err(|e| e.to_string())?;
    let log = session
        .stderr
        .take()
        .and_then(|h| h.join().ok())
        .unwrap_or_default();

    if kill {
        let _ = std::fs::remove_file(&session.output);
        return Ok(session.output);
    }
    if !status.success() {
        let _ = std::fs::remove_file(&session.output);
        return Err(if log.is_empty() {
            format!("ffmpeg exited with {status}")
        } else {
            log
        });
    }
    write_result?;
    Ok(session.output)
}

/// Closes the frame stream and waits for FFmpeg to finalize the file.
#[tauri::command]
pub async fn export_finish(app: AppHandle) -> Result<String, String> {
    finish_blocking(app, false).await
}

#[tauri::command]
pub async fn export_cancel(app: AppHandle) -> Result<(), String> {
    finish_blocking(app, true).await.map(|_| ())
}

/// Waiting on FFmpeg blocks, so it runs off the async runtime's worker threads.
async fn finish_blocking(app: AppHandle, kill: bool) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || finish_session(&app.state::<ExportState>(), kill))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn job(audio: Vec<AudioSegment>) -> ExportJob {
        ExportJob {
            output: "out.mp4".into(),
            width: 64,
            height: 36,
            fps_num: 30,
            fps_den: 1,
            duration: 1.0,
            encoder: "libx264".into(),
            quality: "medium".into(),
            video_bitrate: None,
            audio_bitrate: 192,
            flip_vertical: false,
            input_format: None,
            audio_channels: 2,
            audio,
            buses: vec![],
            master: String::new(),
        }
    }

    #[test]
    fn silent_export_uses_null_source() {
        let args = build_args(&job(vec![])).join(" ");
        assert!(args.contains("anullsrc"));
        assert!(args.contains("[1:a]anull[aout]"));
    }

    #[test]
    fn audio_segments_are_delayed_and_mixed() {
        let args = build_args(&job(vec![AudioSegment {
            path: "a.wav".into(),
            source_in: 2.0,
            duration: 0.5,
            start: 0.25,
            volume: 0.5,
            volume_expr: None,
            bus: 0,
            filter: None,
            speed: None,
            denoise: None,
            pitch: None,
            formant: false,
        }]))
        .join(" ");
        assert!(args.contains("-ss 2.000000 -t 0.500000 -i a.wav"));
        // Delayed to the exact sample, with tiny fades at both edges against clicks.
        assert!(args.contains("adelay=12000S:all=1"));
        assert!(args.contains("atrim=duration=0.500000,asetpts=PTS-STARTPTS,afade=t=in:d=0.005000,afade=t=out:st=0.495000:d=0.005000"));
        assert!(args.contains("amix=inputs=1"));
    }

    #[test]
    fn animated_volume_is_quoted_for_the_filter_graph() {
        let args = build_args(&job(vec![AudioSegment {
            path: "a.wav".into(),
            source_in: 0.0,
            duration: 1.0,
            start: 0.0,
            volume: 1.0,
            volume_expr: Some("if(lt(t,0.5),t*2,1)".into()),
            bus: 0,
            filter: None,
            speed: None,
            denoise: None,
            pitch: None,
            formant: false,
        }]))
        .join(" ");
        assert!(args.contains("volume='if(lt(t,0.5),t*2,1)':eval=frame"));
    }

    #[test]
    fn faster_and_slower_clips_read_more_or_less_source_at_the_same_pitch() {
        assert_eq!(tempo_filter(1.0), "");
        assert_eq!(tempo_filter(1.5), "atempo=1.500000,");
        assert_eq!(tempo_filter(4.0), "atempo=2,atempo=2.000000,");
        assert_eq!(tempo_filter(0.25), "atempo=0.5,atempo=0.500000,");
        let args = build_args(&job(vec![AudioSegment {
            path: "a.wav".into(),
            source_in: 1.0,
            duration: 2.0,
            start: 0.0,
            volume: 1.0,
            volume_expr: None,
            bus: 0,
            filter: None,
            speed: Some(2.0),
            denoise: None,
            pitch: None,
            formant: false,
        }]))
        .join(" ");
        assert!(args.contains("-ss 1.000000 -t 4.000000 -i a.wav"));
        assert!(args.contains("aformat=channel_layouts=stereo,atempo=2.000000,atrim=duration=2.000000"));
    }

    #[test]
    fn denoised_clips_decode_a_preroll_and_drop_it_after_the_filter() {
        let seg = |source_in: f64| AudioSegment {
            path: "v.mp4".into(),
            source_in,
            duration: 2.0,
            start: 0.0,
            volume: 1.0,
            volume_expr: None,
            bus: 0,
            filter: None,
            speed: None,
            denoise: Some("afftdn=nr=18:nf=-50".into()),
            pitch: None,
            formant: false,
        };
        let args = build_args(&job(vec![seg(5.0)])).join(" ");
        assert!(args.contains("-ss 4.000000 -t 3.000000 -i v.mp4"));
        assert!(args.contains("stereo,afftdn=nr=18:nf=-50,atrim=start=1.000000,asetpts=PTS-STARTPTS,atrim=duration=2.000000"));
        // Near the start of the file the pre-roll is what there is.
        let args = build_args(&job(vec![seg(0.25)])).join(" ");
        assert!(args.contains("-ss 0.000000 -t 2.250000") && args.contains("atrim=start=0.250000"));
    }

    #[test]
    fn pitch_shifts_keep_the_length_with_or_without_rubber_band() {
        assert_eq!(stretch_filter_with(1.5, 0.0, false, true), "atempo=1.500000,");
        assert_eq!(stretch_filter_with(1.0, 12.0, true, true), "rubberband=tempo=1.000000:pitch=2.000000:formant=preserved,");
        assert_eq!(stretch_filter_with(2.0, -12.0, false, true), "rubberband=tempo=2.000000:pitch=0.500000,");
        // Without it: an octave up plays twice as fast, then is slowed back by half.
        assert_eq!(stretch_filter_with(1.0, 12.0, false, false), "asetrate=96000.000,aresample=48000,atempo=0.500000,");
    }

    #[test]
    fn long_graphs_go_through_a_file() {
        assert_eq!(graph_args("[0:a]anull[aout]")[0], "-filter_complex");
        let long = format!("[0:a]{}anull[aout]", "anull,".repeat(2000));
        let args = graph_args(&long);
        assert_eq!(args[0], "-filter_complex_script");
        assert_eq!(std::fs::read_to_string(&args[1]).unwrap(), long);
    }

    #[test]
    fn loudness_values_become_a_linear_loudnorm() {
        let log = "[Parsed_loudnorm_0 @ 0x1]
{
	\"input_i\" : \"-21.30\",
	\"input_tp\" : \"-4.10\",
	\"input_lra\" : \"6.20\",
	\"input_thresh\" : \"-31.70\",
	\"output_i\" : \"-14.1\",
	\"target_offset\" : \"0.10\"
}
";
        let f = loudness_filter_for(-14.0, loudnorm_values(log));
        assert!(f.starts_with("loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=-21.3:measured_TP=-4.1:measured_LRA=6.2:measured_thresh=-31.7:offset=0.1:linear=true"));
        // Silence (-inf) is left alone.
        let silent = log.replace("-21.30", "-inf");
        assert_eq!(loudness_filter_for(-14.0, loudnorm_values(&silent)), "");
    }

    #[test]
    fn audio_measuring_graph_numbers_inputs_from_zero() {
        let j = job(vec![AudioSegment {
            path: "a.wav".into(),
            source_in: 0.0,
            duration: 1.0,
            start: 0.0,
            volume: 1.0,
            volume_expr: None,
            bus: 0,
            filter: None,
            speed: None,
            denoise: None,
            pitch: None,
            formant: false,
        }]);
        let (inputs, graph) = audio_part(&j, 0);
        assert!(inputs.contains(&"a.wav".to_string()));
        assert!(graph.starts_with("[0:a]aresample"));
        assert!(graph.ends_with("[aout]"));
    }

    #[test]
    fn tracks_get_their_own_bus_and_master() {
        let seg = |bus: usize| AudioSegment {
            path: "a.wav".into(),
            source_in: 0.0,
            duration: 1.0,
            start: 0.0,
            volume: 1.0,
            volume_expr: None,
            bus,
            filter: None,
            speed: None,
            denoise: None,
            pitch: None,
            formant: false,
        };
        let mut j = job(vec![seg(0), seg(0), seg(1)]);
        j.buses = vec!["highpass=f=80".into(), String::new()];
        j.master = "volume=0.5".into();
        let args = build_args(&j).join(" ");
        assert!(args.contains("[a0][a1]amix=inputs=2:normalize=0:dropout_transition=0,highpass=f=80[b0]"));
        assert!(args.contains("[a2]anull[b1]"));
        assert!(args.contains("[b0][b1]amix=inputs=2:normalize=0:dropout_transition=0,volume=0.5,apad"));
    }

    /// End-to-end encode through a real FFmpeg; skipped when FFmpeg is missing.
    #[test]
    fn encodes_piped_frames() {
        let dir = std::env::temp_dir().join("videoedit-export-test");
        std::fs::create_dir_all(&dir).unwrap();
        let out = dir.join("out.mp4");
        let mut j = job(vec![]);
        j.output = out.to_string_lossy().into_owned();
        let mut cmd = ffmpeg::ffmpeg();
        cmd.args(build_args(&j)).stdin(Stdio::piped()).stderr(Stdio::piped());
        let Ok(mut child) = cmd.spawn() else { return };
        {
            let mut stdin = child.stdin.take().unwrap();
            for i in 0..30u8 {
                stdin.write_all(&vec![i * 8; 64 * 36 * 4]).unwrap();
            }
        }
        let output = child.wait_with_output().unwrap();
        assert!(output.status.success(), "{}", String::from_utf8_lossy(&output.stderr));
        assert!(std::fs::metadata(&out).unwrap().len() > 0);
    }
}
