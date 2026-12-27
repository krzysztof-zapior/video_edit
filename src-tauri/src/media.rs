//! Media inspection: probing, thumbnails, encoder detection and optimized media.

use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};
use std::path::Path;
use std::sync::OnceLock;

use serde::Serialize;
use serde_json::Value;
use tauri::AppHandle;

use crate::ffmpeg;

const IMAGE_EXTENSIONS: &[&str] = &["png", "jpg", "jpeg", "bmp", "webp", "gif", "tif", "tiff"];

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaInfo {
    /// "video", "audio" or "image".
    kind: String,
    duration: f64,
    width: u32,
    height: u32,
    fps: f64,
    has_video: bool,
    has_audio: bool,
    video_codec: Option<String>,
    audio_codec: Option<String>,
    size: u64,
}

fn is_image_path(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| IMAGE_EXTENSIONS.contains(&e.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

fn probe_blocking(path: &str) -> Result<MediaInfo, String> {
    let meta = std::fs::metadata(path).map_err(|e| format!("{path}: {e}"))?;
    let mut cmd = ffmpeg::ffprobe();
    cmd.args(["-v", "error", "-print_format", "json", "-show_format", "-show_streams"])
        .arg(path);
    let out = ffmpeg::run(cmd)?;
    let json: Value = serde_json::from_slice(&out.stdout).map_err(|e| e.to_string())?;
    let streams = json["streams"].as_array().cloned().unwrap_or_default();

    // Cover art in audio files shows up as a video stream flagged as attached_pic.
    let video = streams.iter().find(|s| {
        s["codec_type"] == "video" && s["disposition"]["attached_pic"].as_i64().unwrap_or(0) == 0
    });
    let audio = streams.iter().find(|s| s["codec_type"] == "audio");

    let duration = json["format"]["duration"]
        .as_str()
        .and_then(|d| d.parse::<f64>().ok())
        .or_else(|| video.and_then(|v| v["duration"].as_str()?.parse().ok()))
        .unwrap_or(0.0);

    let image = is_image_path(Path::new(path));
    let kind = if image {
        "image"
    } else if video.is_some() {
        "video"
    } else if audio.is_some() {
        "audio"
    } else {
        return Err(format!("{path}: no audio or video streams"));
    };

    let dim = |key: &str| video.and_then(|v| v[key].as_u64()).unwrap_or(0) as u32;
    let fps = video
        .and_then(|v| v["avg_frame_rate"].as_str().and_then(ffmpeg::parse_rational))
        .filter(|f| f.is_finite() && *f > 0.0)
        .or_else(|| video.and_then(|v| v["r_frame_rate"].as_str().and_then(ffmpeg::parse_rational)))
        .unwrap_or(0.0);

    Ok(MediaInfo {
        kind: kind.into(),
        duration: if image { 0.0 } else { duration },
        width: dim("width"),
        height: dim("height"),
        fps: if image { 0.0 } else { fps },
        has_video: video.is_some(),
        has_audio: audio.is_some() && !image,
        video_codec: video.and_then(|v| v["codec_name"].as_str()).map(String::from),
        audio_codec: audio.and_then(|a| a["codec_name"].as_str()).map(String::from),
        size: meta.len(),
    })
}

#[tauri::command]
pub async fn probe_media(path: String) -> Result<MediaInfo, String> {
    tauri::async_runtime::spawn_blocking(move || probe_blocking(&path))
        .await
        .map_err(|e| e.to_string())?
}

pub(crate) use edit_shared::cache::{cache_dir, cache_key};

/// Extracts a small JPEG frame at `time` seconds; returns its path.
#[tauri::command]
pub async fn media_thumbnail(app: AppHandle, path: String, time: f64) -> Result<String, String> {
    let dir = cache_dir(&app, "thumbs")?;
    tauri::async_runtime::spawn_blocking(move || {
        let out = dir.join(format!("{}_{}.jpg", cache_key(&path), (time * 1000.0) as u64));
        if out.exists() {
            return Ok(out.to_string_lossy().into_owned());
        }
        let mut cmd = ffmpeg::ffmpeg();
        cmd.args(["-hide_banner", "-loglevel", "error", "-y"]);
        if time > 0.0 && !is_image_path(Path::new(&path)) {
            cmd.args(["-ss", &format!("{time:.3}")]);
        }
        cmd.arg("-i").arg(&path).args([
            "-frames:v",
            "1",
            "-vf",
            "scale=320:-2",
            "-q:v",
            "4",
        ]);
        cmd.arg(&out);
        ffmpeg::run(cmd)?;
        Ok(out.to_string_lossy().into_owned())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Sample rate of decoded preview audio (matches export).
pub const PREVIEW_RATE: u32 = 48_000;

/// Seconds decoded before a filtered stretch and thrown away, so filters with memory
/// (noise reduction, high-pass) have settled: stretches decoded apart then join
/// sample for sample as if decoded in one go.
pub const FILTER_PREROLL: f64 = 1.0;

/// Decodes `duration` seconds of a file's audio from `start` as interleaved
/// stereo 32-bit float samples at 48 kHz, for sample-accurate preview playback,
/// optionally through `filter` (noise reduction), then sped up or slowed down by `speed`
/// at the same pitch (the output is then `duration / speed` long) and shifted by
/// `pitch` semitones at the same length.
#[tauri::command]
pub async fn audio_chunk(
    path: String,
    start: f64,
    duration: f64,
    filter: Option<String>,
    speed: Option<f64>,
    pitch: Option<f64>,
    formant: Option<bool>,
) -> Result<tauri::ipc::Response, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut cmd = ffmpeg::ffmpeg();
        cmd.args(["-hide_banner", "-loglevel", "error", "-nostdin"]);
        let filter = filter.filter(|f| !f.trim().is_empty());
        let pre = if filter.is_some() { FILTER_PREROLL.min(start.max(0.0)) } else { 0.0 };
        if start - pre > 0.0 {
            cmd.args(["-ss", &format!("{:.6}", start - pre)]);
        }
        cmd.args(["-t", &format!("{:.6}", duration + pre)]).arg("-i").arg(&path);
        let rate = PREVIEW_RATE.to_string();
        cmd.args(["-vn", "-ac", "2", "-ar", &rate]);
        let tempo = crate::export::stretch_filter(
            speed.filter(|s| s.is_finite() && *s > 0.0).unwrap_or(1.0),
            pitch.unwrap_or(0.0),
            formant.unwrap_or(false),
        );
        // Filters run at the file's own rate; the stretch expects 48 kHz.
        let mut chain = match &filter {
            Some(f) => format!("{},atrim=start={pre:.6},asetpts=PTS-STARTPTS,", f.trim()),
            None => String::new(),
        };
        if !tempo.is_empty() {
            chain.push_str("aresample=48000,");
        }
        chain.push_str(&tempo);
        let chain = chain.trim_end_matches(',');
        if !chain.is_empty() {
            cmd.args(["-af", chain]);
        }
        cmd.args(["-f", "f32le", "-acodec", "pcm_f32le", "-"]);
        let out = ffmpeg::run(cmd)?;
        Ok(tauri::ipc::Response::new(out.stdout))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Window of one loudness reading, seconds.
pub const LEVEL_WINDOW: f64 = 0.02;

/// RMS level in dBFS of every 20 ms of a file's audio (mono mix), as little-endian
/// float32: what silence detection, ducking and the noise floor are worked out from.
#[tauri::command]
pub async fn audio_levels(path: String) -> Result<tauri::ipc::Response, String> {
    tauri::async_runtime::spawn_blocking(move || {
        const RATE: u32 = 16_000;
        let mut cmd = ffmpeg::ffmpeg();
        cmd.args(["-hide_banner", "-loglevel", "error", "-nostdin", "-i"]).arg(&path);
        cmd.args(["-vn", "-ac", "1", "-ar", &RATE.to_string(), "-f", "f32le", "-acodec", "pcm_f32le", "-"]);
        let out = ffmpeg::run(cmd)?;
        let samples: Vec<f32> = out.stdout.chunks_exact(4).map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]])).collect();
        Ok(tauri::ipc::Response::new(levels_db(&samples, (RATE as f64 * LEVEL_WINDOW) as usize)))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// RMS of each `window` samples in dBFS (floor -100), as float32 bytes.
fn levels_db(samples: &[f32], window: usize) -> Vec<u8> {
    let mut out = Vec::with_capacity(samples.len() / window.max(1) * 4 + 4);
    for w in samples.chunks(window.max(1)) {
        let ms = w.iter().map(|v| (*v as f64) * (*v as f64)).sum::<f64>() / w.len() as f64;
        let db = if ms > 0.0 { (10.0 * ms.log10()).max(-100.0) } else { -100.0 };
        out.extend_from_slice(&(db as f32).to_le_bytes());
    }
    out
}

/// Length of one waveform reading, seconds.
pub const PEAK_WINDOW: f64 = 0.005;
/// Quietest level the waveform shows; the scale runs from here to 0 dBFS.
const PEAK_FLOOR_DB: f64 = -60.0;

/// Peak of every 5 ms of a file's audio (mono mix) on a decibel scale, one byte each
/// (0 = -60 dBFS or quieter, 255 = full scale): the timeline draws its waveforms from
/// these at any zoom, and quiet recordings stay readable.
#[tauri::command]
pub async fn audio_peaks(path: String) -> Result<tauri::ipc::Response, String> {
    tauri::async_runtime::spawn_blocking(move || {
        const RATE: u32 = 16_000;
        let mut cmd = ffmpeg::ffmpeg();
        cmd.args(["-hide_banner", "-loglevel", "error", "-nostdin", "-i"]).arg(&path);
        cmd.args(["-vn", "-ac", "1", "-ar", &RATE.to_string(), "-f", "f32le", "-acodec", "pcm_f32le", "-"]);
        let out = ffmpeg::run(cmd)?;
        let samples: Vec<f32> = out.stdout.chunks_exact(4).map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]])).collect();
        Ok(tauri::ipc::Response::new(peaks_db(&samples, (RATE as f64 * PEAK_WINDOW) as usize)))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Peak of each `window` samples, mapped from PEAK_FLOOR_DB…0 dBFS to 0…255.
fn peaks_db(samples: &[f32], window: usize) -> Vec<u8> {
    samples
        .chunks(window.max(1))
        .map(|w| {
            let peak = w.iter().fold(0f32, |m, v| m.max(v.abs())) as f64;
            let db = if peak > 0.0 { 20.0 * peak.log10() } else { PEAK_FLOOR_DB };
            ((db - PEAK_FLOOR_DB) / -PEAK_FLOOR_DB * 255.0).round().clamp(0.0, 255.0) as u8
        })
        .collect()
}

/// Encoders worth offering, in order of preference within each codec.
const CANDIDATE_ENCODERS: &[&str] = &[
    "h264_nvenc",
    "hevc_nvenc",
    "av1_nvenc",
    "h264_qsv",
    "hevc_qsv",
    "h264_amf",
    "hevc_amf",
    "libx264",
    "libx265",
];

/// An encoder can be compiled into FFmpeg but still fail without the matching GPU,
/// so each candidate is test-encoded once.
fn encoder_works(name: &str) -> bool {
    let mut cmd = ffmpeg::ffmpeg();
    cmd.args([
        "-hide_banner",
        "-loglevel",
        "error",
        "-f",
        "lavfi",
        "-i",
        "color=c=black:s=320x240:r=30:d=0.2",
        "-pix_fmt",
        if name.ends_with("_qsv") { "nv12" } else { "yuv420p" },
        "-c:v",
        name,
        "-f",
        "null",
        "-",
    ]);
    ffmpeg::run(cmd).is_ok()
}

static ENCODERS: OnceLock<Vec<String>> = OnceLock::new();

pub fn available_encoders() -> &'static [String] {
    ENCODERS.get_or_init(|| {
        let handles: Vec<_> = CANDIDATE_ENCODERS
            .iter()
            .map(|name| std::thread::spawn(move || (name, encoder_works(name))))
            .collect();
        handles
            .into_iter()
            .filter_map(|h| h.join().ok())
            .filter(|(_, ok)| *ok)
            .map(|(name, _)| name.to_string())
            .collect()
    })
}

#[tauri::command]
pub async fn detect_encoders() -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(|| available_encoders().to_vec())
        .await
        .map_err(|e| e.to_string())
}

/// Fastest working H.264 encoder.
pub fn best_h264_encoder() -> &'static str {
    let found = available_encoders();
    ["h264_nvenc", "h264_qsv", "h264_amf"]
        .into_iter()
        .find(|e| found.iter().any(|f| f == e))
        .unwrap_or("libx264")
}

/// Transcodes media the preview engine cannot decode (e.g. ProRes, MKV) into
/// high-quality H.264/AAC MP4 that the WebView plays natively.
#[tauri::command]
pub async fn optimize_media(app: AppHandle, path: String, has_video: bool) -> Result<String, String> {
    let dir = cache_dir(&app, "optimized")?;
    tauri::async_runtime::spawn_blocking(move || {
        let ext = if has_video { "mp4" } else { "m4a" };
        let out = dir.join(format!("{}.{ext}", cache_key(&path)));
        if out.exists() {
            return Ok(out.to_string_lossy().into_owned());
        }
        let tmp = out.with_extension(format!("partial.{ext}"));
        let mut cmd = ffmpeg::ffmpeg();
        cmd.args(["-hide_banner", "-loglevel", "error", "-y", "-i"]).arg(&path);
        if has_video {
            let enc = best_h264_encoder();
            cmd.args(["-map", "0:v:0", "-map", "0:a?", "-c:v", enc]);
            cmd.args(quality_args(enc, Quality::High));
            cmd.args(["-pix_fmt", if enc.ends_with("_qsv") { "nv12" } else { "yuv420p" }]);
            // Short GOP keeps seeking in the preview responsive.
            cmd.args(["-g", "30", "-movflags", "+faststart"]);
        } else {
            cmd.args(["-vn"]);
        }
        cmd.args(["-c:a", "aac", "-b:a", "256k"]).arg(&tmp);
        ffmpeg::run(cmd)?;
        std::fs::rename(&tmp, &out).map_err(|e| e.to_string())?;
        Ok(out.to_string_lossy().into_owned())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[derive(Clone, Copy)]
pub enum Quality {
    Max,
    High,
    Medium,
    Low,
}

impl Quality {
    pub fn parse(s: &str) -> Self {
        match s {
            "max" => Quality::Max,
            "medium" => Quality::Medium,
            "low" => Quality::Low,
            _ => Quality::High,
        }
    }
}

/// Rate control: constant quality per level, or a target bitrate.
#[derive(Clone, Copy)]
pub enum RateControl {
    Quality(Quality),
    /// Average bitrate in kbit/s; peaks may reach 1.5×.
    Bitrate(u32),
}

/// Rate-control arguments giving roughly comparable visual quality per encoder family.
pub fn quality_args(encoder: &str, q: Quality) -> Vec<String> {
    rate_args(encoder, RateControl::Quality(q))
}

pub fn rate_args(encoder: &str, rc: RateControl) -> Vec<String> {
    let hevc = encoder.starts_with("hevc") || encoder == "libx265";
    let s = |v: &[&str]| v.iter().map(|x| x.to_string()).collect::<Vec<String>>();
    let mut args = match rc {
        RateControl::Quality(q) => {
            let pick = |mx: u32, h: u32, m: u32, l: u32| match q {
                Quality::Max => mx,
                Quality::High => h,
                Quality::Medium => m,
                Quality::Low => l,
            };
            let slow = matches!(q, Quality::Max);
            if encoder.ends_with("_nvenc") {
                let mut a = s(&["-preset", if slow { "p7" } else { "p5" }, "-tune", "hq", "-rc", "vbr", "-cq"]);
                a.push(pick(16, 19, 24, 29).to_string());
                a.extend(s(&["-b:v", "0", "-spatial-aq", "1", "-temporal-aq", "1"]));
                if slow {
                    a.extend(s(&["-multipass", "fullres"]));
                }
                a
            } else if encoder.ends_with("_qsv") {
                let mut a = s(&["-preset", if slow { "veryslow" } else { "slow" }, "-global_quality"]);
                a.push(pick(17, 20, 25, 30).to_string());
                a
            } else if encoder.ends_with("_amf") {
                let qp = pick(16, 20, 25, 30).to_string();
                let mut a = s(&["-quality", "quality", "-rc", "cqp", "-qp_i"]);
                a.extend([qp.clone(), "-qp_p".into(), qp]);
                a
            } else {
                let crf = if hevc { pick(18, 21, 26, 31) } else { pick(15, 18, 23, 28) };
                let mut a = s(&["-preset", if slow { "slow" } else { "medium" }, "-crf"]);
                a.push(crf.to_string());
                a
            }
        }
        RateControl::Bitrate(kbps) => {
            let (b, max, buf) = (format!("{kbps}k"), format!("{}k", kbps * 3 / 2), format!("{}k", kbps * 2));
            let mut a = if encoder.ends_with("_nvenc") {
                s(&["-preset", "p6", "-tune", "hq", "-rc", "vbr", "-multipass", "fullres", "-spatial-aq", "1"])
            } else if encoder.ends_with("_qsv") {
                s(&["-preset", "slow"])
            } else if encoder.ends_with("_amf") {
                s(&["-quality", "quality", "-rc", "vbr_peak"])
            } else {
                s(&["-preset", "medium"])
            };
            a.extend(["-b:v".into(), b, "-maxrate".into(), max, "-bufsize".into(), buf]);
            a
        }
    };
    if hevc {
        // Lets QuickTime and most players recognise HEVC in MP4.
        args.extend(["-tag:v".into(), "hvc1".into()]);
    }
    args
}

/// Renders the whole file's waveform to a wide PNG (transparent background), used
/// for audio thumbnails and as the background of audio clips on the timeline.
#[tauri::command]
pub async fn media_waveform(app: AppHandle, path: String) -> Result<String, String> {
    let dir = cache_dir(&app, "waves")?;
    tauri::async_runtime::spawn_blocking(move || {
        let out = dir.join(format!("{}.png", cache_key(&path)));
        if out.exists() {
            return Ok(out.to_string_lossy().into_owned());
        }
        let mut cmd = ffmpeg::ffmpeg();
        cmd.args(["-hide_banner", "-loglevel", "error", "-y", "-i"])
            .arg(&path)
            .args([
                "-filter_complex",
                "[0:a]aformat=channel_layouts=mono,showwavespic=s=2400x160:colors=#7fd6ac:scale=sqrt",
                "-frames:v",
                "1",
            ])
            .arg(&out);
        ffmpeg::run(cmd)?;
        Ok(out.to_string_lossy().into_owned())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Peak level (dBFS) of a stretch of a file's audio, for normalising clips.
#[tauri::command]
pub async fn audio_peak(path: String, start: f64, duration: f64) -> Result<f64, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut cmd = ffmpeg::ffmpeg();
        cmd.args(["-hide_banner", "-nostats", "-ss", &format!("{start:.6}"), "-t", &format!("{duration:.6}"), "-i"])
            .arg(&path)
            .args(["-vn", "-af", "volumedetect", "-f", "null", "-"]);
        let out = cmd.output().map_err(|e| e.to_string())?;
        let log = String::from_utf8_lossy(&out.stderr);
        log.lines()
            .find_map(|l| l.split("max_volume:").nth(1))
            .and_then(|v| v.trim().trim_end_matches("dB").trim().parse::<f64>().ok())
            .ok_or_else(|| "no audio level found".to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Frames per reversed piece: FFmpeg's `reverse` holds a whole piece in memory.
const REVERSE_PIECE_FRAMES: u32 = 30;

/// Renders `duration` seconds of a file from `start` played backwards (picture and sound)
/// into the cache and returns its path. The stretch is reversed in short pieces, which
/// are then joined last to first; their sound stays uncompressed until the final file so
/// the joins don't click.
#[tauri::command]
pub async fn reverse_media(app: AppHandle, path: String, start: f64, duration: f64, fps: f64, has_video: bool, has_audio: bool) -> Result<String, String> {
    let dir = cache_dir(&app, "reversed")?;
    tauri::async_runtime::spawn_blocking(move || {
        let key = format!("{}-{:016x}", cache_key(&path), {
            let mut h = DefaultHasher::new();
            format!("{start:.4}|{duration:.4}").hash(&mut h);
            h.finish()
        });
        let ext = if has_video { "mp4" } else { "m4a" };
        let out = dir.join(format!("{key}.{ext}"));
        if out.exists() {
            return Ok(out.to_string_lossy().into_owned());
        }
        let parts = dir.join(format!("{key}.parts"));
        std::fs::create_dir_all(&parts).map_err(|e| e.to_string())?;
        let fps = if fps.is_finite() && fps > 1.0 { fps } else { 30.0 };
        // Whole frames per piece (about a second of video; longer for sound alone).
        let frames = if has_video { REVERSE_PIECE_FRAMES.max(fps.round() as u32) } else { (fps * 10.0).round() as u32 };
        let piece = frames as f64 / fps;
        let count = ((duration / piece) - 1e-6).ceil().max(1.0) as usize;
        let mut list = String::new();
        for i in 0..count {
            let s = start + i as f64 * piece;
            let len = piece.min(start + duration - s);
            let file = parts.join(format!("part{i:05}.mkv"));
            let mut cmd = ffmpeg::ffmpeg();
            cmd.args(["-hide_banner", "-loglevel", "error", "-y", "-ss", &format!("{s:.6}"), "-t", &format!("{len:.6}"), "-i"]).arg(&path);
            if has_video {
                cmd.args(["-map", "0:v:0", "-vf", "reverse", "-c:v", "libx264", "-preset", "veryfast", "-crf", "15", "-pix_fmt", "yuv420p", "-g", "15"]);
                cmd.args(["-frames:v", &((len * fps).round().max(1.0) as u32).to_string()]);
            }
            if has_audio {
                cmd.args(["-map", "0:a:0?", "-af", "areverse", "-c:a", "pcm_s16le", "-ar", "48000", "-ac", "2"]);
            }
            cmd.arg(&file);
            ffmpeg::run(cmd)?;
            list = format!("file '{}'\n{list}", file.to_string_lossy().replace('\\', "/").replace('\'', "'\\''"));
        }
        let list_file = parts.join("list.txt");
        std::fs::write(&list_file, list).map_err(|e| e.to_string())?;
        let tmp = out.with_extension(format!("partial.{ext}"));
        let mut cmd = ffmpeg::ffmpeg();
        cmd.args(["-hide_banner", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i"]).arg(&list_file);
        if has_video {
            cmd.args(["-c:v", "copy", "-movflags", "+faststart"]);
        }
        if has_audio {
            cmd.args(["-c:a", "aac", "-b:a", "256k"]);
        }
        cmd.arg(&tmp);
        ffmpeg::run(cmd)?;
        std::fs::rename(&tmp, &out).map_err(|e| e.to_string())?;
        let _ = std::fs::remove_dir_all(&parts);
        Ok(out.to_string_lossy().into_owned())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn peaks_are_on_a_decibel_scale() {
        // Full scale, -30 dBFS (half way), silence.
        let mut s = vec![1.0f32; 80];
        s.extend(vec![0.031_622_8f32; 80]);
        s.extend(vec![0.0f32; 80]);
        assert_eq!(peaks_db(&s, 80), vec![255, 128, 0]);
    }
}
