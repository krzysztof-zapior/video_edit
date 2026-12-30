//! Voiceover recording: the microphone goes into a 48 kHz mono WAV file, optionally through
//! RNNoise (the noise suppression OBS uses). The page plays the timeline meanwhile and lines the
//! file up by the wall-clock time its first sample was captured at.

use std::fs::File;
use std::io::{BufWriter, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use nnnoiseless::DenoiseState;
use serde::Serialize;
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager, State};

const RATE: u32 = 48000;
const FRAME: usize = DenoiseState::FRAME_SIZE;
/// Samples per level reading sent to the page (50 ms).
const LEVEL_EVERY: usize = RATE as usize / 20;
/// A sample this loud has hit the converter's limit.
const FULL_SCALE: f32 = 0.999;
/// This many of them in a take are distortion one hears, not a single knock.
const CLIPPED_SAMPLES: usize = 100;
/// The WAV header is brought up to date this often, so a crash loses next to nothing.
const HEADER_EVERY: u32 = RATE;

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct InputDevice {
    id: String,
    name: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Started {
    path: String,
    /// When the file's first sample was captured, ms since the Unix epoch.
    started_at: f64,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub enum RecordEvent {
    /// Peak (0..1) of the next 50 ms of the file.
    Level(f32),
    /// The microphone is overdriven: its sensitivity is too high. Sent once.
    Clipped,
    /// The microphone stopped delivering sound; what was recorded is kept.
    Failed(String),
}

struct Active {
    stop: Arc<AtomicBool>,
    path: PathBuf,
    /// Seconds written, once the file is complete.
    done: mpsc::Receiver<Result<f64, String>>,
}

#[derive(Default)]
pub struct RecordState(Mutex<Option<Active>>);

/// Stops the level meter of the recording settings, while it runs.
#[derive(Default)]
pub struct MonitorState(Mutex<Option<Arc<AtomicBool>>>);

/// Mono 24-bit PCM WAV, playable at any moment while it grows.
struct Wav {
    out: BufWriter<File>,
    samples: u32,
    since_header: u32,
}

impl Wav {
    fn create(path: &Path) -> std::io::Result<Self> {
        let mut wav = Wav { out: BufWriter::new(File::create(path)?), samples: 0, since_header: 0 };
        wav.out.write_all(&Self::header(0))?;
        Ok(wav)
    }

    fn header(samples: u32) -> [u8; 44] {
        let data = samples.saturating_mul(3);
        let mut h = [0u8; 44];
        h[0..4].copy_from_slice(b"RIFF");
        h[4..8].copy_from_slice(&data.saturating_add(36).to_le_bytes());
        h[8..16].copy_from_slice(b"WAVEfmt ");
        h[16..20].copy_from_slice(&16u32.to_le_bytes());
        h[20..22].copy_from_slice(&1u16.to_le_bytes());
        h[22..24].copy_from_slice(&1u16.to_le_bytes());
        h[24..28].copy_from_slice(&RATE.to_le_bytes());
        h[28..32].copy_from_slice(&(RATE * 3).to_le_bytes());
        h[32..34].copy_from_slice(&3u16.to_le_bytes());
        h[34..36].copy_from_slice(&24u16.to_le_bytes());
        h[36..40].copy_from_slice(b"data");
        h[40..44].copy_from_slice(&data.to_le_bytes());
        h
    }

    fn write(&mut self, samples: &[f32]) -> std::io::Result<()> {
        for s in samples {
            let v = (s.clamp(-1.0, 1.0) * 8_388_607.0) as i32;
            self.out.write_all(&v.to_le_bytes()[..3])?;
        }
        self.samples += samples.len() as u32;
        self.since_header += samples.len() as u32;
        if self.since_header >= HEADER_EVERY {
            self.update_header()?;
        }
        Ok(())
    }

    fn update_header(&mut self) -> std::io::Result<()> {
        self.since_header = 0;
        self.out.seek(SeekFrom::Start(0))?;
        self.out.write_all(&Self::header(self.samples))?;
        self.out.seek(SeekFrom::End(0))?;
        self.out.flush()
    }
}

/// RNNoise in blocks of any size, with its delay of one frame taken out.
struct Denoiser {
    state: Box<DenoiseState<'static>>,
    input: Vec<f32>,
    /// The first frame out only fades in; dropping it also cancels the delay.
    primed: bool,
}

impl Denoiser {
    fn new() -> Self {
        Denoiser { state: DenoiseState::new(), input: Vec::new(), primed: false }
    }

    fn push(&mut self, samples: &[f32]) -> Vec<f32> {
        // RNNoise works on 16-bit sample values.
        self.input.extend(samples.iter().map(|s| s * 32768.0));
        let whole = self.input.len() / FRAME * FRAME;
        let mut out = Vec::with_capacity(whole);
        let mut frame = [0.0f32; FRAME];
        for block in self.input[..whole].chunks_exact(FRAME) {
            self.state.process_frame(&mut frame, block);
            if self.primed {
                out.extend(frame.iter().map(|s| s / 32768.0));
            }
            self.primed = true;
        }
        self.input.drain(..whole);
        out
    }

    /// The sound still inside (up to two frames).
    fn finish(&mut self) -> Vec<f32> {
        let left = self.input.len() + if self.primed { FRAME } else { 0 };
        let mut out = self.push(&[0.0; 2 * FRAME]);
        out.truncate(left);
        out
    }
}

/// Where captured sound goes: noise suppression → file, with levels to the page.
struct Sink {
    /// None: only the levels are wanted.
    wav: Option<Wav>,
    denoise: Option<Denoiser>,
    peak: f32,
    counted: usize,
    /// Samples at full scale as captured (noise suppression would hide them).
    clipped: usize,
    events: Channel<RecordEvent>,
    started: Option<mpsc::Sender<Result<f64, String>>>,
}

impl Sink {
    /// `age`: how long ago the first of these samples was captured.
    fn push(&mut self, samples: &[f32], age: Duration) -> Result<(), String> {
        if samples.is_empty() {
            return Ok(());
        }
        if let Some(tx) = self.started.take() {
            let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default();
            let _ = tx.send(Ok(now.saturating_sub(age).as_secs_f64() * 1000.0));
        }
        let before = self.clipped;
        self.clipped += samples.iter().filter(|s| s.abs() >= FULL_SCALE).count();
        if before < CLIPPED_SAMPLES && self.clipped >= CLIPPED_SAMPLES {
            let _ = self.events.send(RecordEvent::Clipped);
        }
        match &mut self.denoise {
            Some(d) => {
                let clean = d.push(samples);
                self.write(&clean)
            }
            None => self.write(samples),
        }
    }

    fn write(&mut self, samples: &[f32]) -> Result<(), String> {
        if let Some(wav) = &mut self.wav {
            wav.write(samples).map_err(|e| e.to_string())?;
        }
        for s in samples {
            self.peak = self.peak.max(s.abs());
            self.counted += 1;
            if self.counted == LEVEL_EVERY {
                let _ = self.events.send(RecordEvent::Level(self.peak.min(1.0)));
                self.peak = 0.0;
                self.counted = 0;
            }
        }
        Ok(())
    }

    fn finish(&mut self) -> Result<f64, String> {
        if let Some(mut d) = self.denoise.take() {
            let rest = d.finish();
            self.write(&rest)?;
        }
        let Some(wav) = &mut self.wav else { return Ok(0.0) };
        wav.update_header().map_err(|e| e.to_string())?;
        Ok(wav.samples as f64 / RATE as f64)
    }
}

#[cfg(target_os = "linux")]
mod capture {
    //! PulseAudio (also what PipeWire answers to), through its "simple" client library.
    use super::*;
    use std::ffi::{c_char, c_int, c_void, CStr, CString};

    #[repr(C)]
    struct SampleSpec {
        format: c_int,
        rate: u32,
        channels: u8,
    }
    #[repr(C)]
    struct BufferAttr {
        maxlength: u32,
        tlength: u32,
        prebuf: u32,
        minreq: u32,
        fragsize: u32,
    }
    const FLOAT32LE: c_int = 5;
    const RECORD: c_int = 2;

    type New = unsafe extern "C" fn(
        *const c_char,
        *const c_char,
        c_int,
        *const c_char,
        *const c_char,
        *const SampleSpec,
        *const c_void,
        *const BufferAttr,
        *mut c_int,
    ) -> *mut c_void;
    type Read = unsafe extern "C" fn(*mut c_void, *mut c_void, usize, *mut c_int) -> c_int;
    type Latency = unsafe extern "C" fn(*mut c_void, *mut c_int) -> u64;
    type Free = unsafe extern "C" fn(*mut c_void);
    type StrError = unsafe extern "C" fn(c_int) -> *const c_char;

    pub fn run(device: Option<&str>, stop: &AtomicBool, sink: &mut Sink) -> Result<(), String> {
        let load = |name: &str| unsafe { libloading::Library::new(name) }.map_err(|e| e.to_string());
        let simple = load("libpulse-simple.so.0")?;
        let pulse = load("libpulse.so.0")?;
        // Signatures as declared in pulse/simple.h and pulse/error.h.
        unsafe {
            let new = simple.get::<New>(b"pa_simple_new\0").map_err(|e| e.to_string())?;
            let read = simple.get::<Read>(b"pa_simple_read\0").map_err(|e| e.to_string())?;
            let latency = simple.get::<Latency>(b"pa_simple_get_latency\0").map_err(|e| e.to_string())?;
            let free = simple.get::<Free>(b"pa_simple_free\0").map_err(|e| e.to_string())?;
            let strerror = pulse.get::<StrError>(b"pa_strerror\0").map_err(|e| e.to_string())?;
            let failure = |code: c_int| {
                let text = strerror(code);
                if text.is_null() { format!("PulseAudio error {code}") } else { CStr::from_ptr(text).to_string_lossy().into_owned() }
            };

            let device = device.map(CString::new).transpose().map_err(|e| e.to_string())?;
            let spec = SampleSpec { format: FLOAT32LE, rate: RATE, channels: 1 };
            let mut block = [0.0f32; FRAME];
            let bytes = std::mem::size_of_val(&block);
            let attr = BufferAttr { maxlength: u32::MAX, tlength: u32::MAX, prebuf: u32::MAX, minreq: u32::MAX, fragsize: bytes as u32 };
            let mut err: c_int = 0;
            let stream = new(
                std::ptr::null(),
                c"VideoEdit".as_ptr(),
                RECORD,
                device.as_ref().map_or(std::ptr::null(), |d| d.as_ptr()),
                c"Voiceover".as_ptr(),
                &spec,
                std::ptr::null(),
                &attr,
                &mut err,
            );
            if stream.is_null() {
                return Err(failure(err));
            }
            let mut result = Ok(());
            while !stop.load(Ordering::Relaxed) {
                if read(stream, block.as_mut_ptr().cast(), bytes, &mut err) < 0 {
                    result = Err(failure(err));
                    break;
                }
                // Latency counts from the next sample to be read; this block came before it.
                let mut lag_err: c_int = 0;
                let lag = latency(stream, &mut lag_err);
                let lag = if lag_err == 0 && lag < 5_000_000 { lag } else { 0 };
                let age = Duration::from_micros(lag) + Duration::from_secs_f64(FRAME as f64 / RATE as f64);
                result = sink.push(&block, age);
                if result.is_err() {
                    break;
                }
            }
            free(stream);
            result
        }
    }

    pub fn devices() -> Vec<InputDevice> {
        let out = std::process::Command::new("pactl").args(["list", "sources"]).env("LC_ALL", "C.UTF-8").output();
        out.map(|o| parse_sources(&String::from_utf8_lossy(&o.stdout))).unwrap_or_default()
    }

    /// The source meant by `device`: the default is the one libpulse would open.
    fn source(device: Option<String>) -> String {
        device.or_else(|| std::env::var("PULSE_SOURCE").ok()).unwrap_or_else(|| "@DEFAULT_SOURCE@".into())
    }

    fn pactl(args: &[&str]) -> Result<String, String> {
        let out = std::process::Command::new("pactl").args(args).env("LC_ALL", "C.UTF-8").output().map_err(|e| e.to_string())?;
        if !out.status.success() {
            return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
        }
        Ok(String::from_utf8_lossy(&out.stdout).into_owned())
    }

    /// The system's input volume, dB (0 = 100 %). It drives the hardware gain where there is one, so
    /// turning it down cures an overdriven input, which no later gain could.
    pub fn volume(device: Option<String>) -> Result<f64, String> {
        parse_volume(&pactl(&["get-source-volume", &source(device)])?).ok_or_else(|| "no volume".into())
    }

    pub fn set_volume(device: Option<String>, db: f64) -> Result<(), String> {
        // PulseAudio's own scale: a cubic curve with 65536 at 0 dB.
        let raw = 65536.0 * 10f64.powf(db.clamp(-60.0, 10.0) / 60.0);
        pactl(&["set-source-volume", &source(device), &format!("{}", raw.round() as u32)]).map(|_| ())
    }

    /// "Volume: front-left: 65536 / 100% / 0.00 dB, ..." → the loudest channel's dB, no
    /// lower than -60. Taken from the raw value: the printed dB follow the locale.
    pub(super) fn parse_volume(text: &str) -> Option<f64> {
        let raw = text.split(',').filter_map(|c| c.split('/').next()?.rsplit(':').next()?.trim().parse::<u32>().ok()).max()?;
        Some((60.0 * (raw as f64 / 65536.0).log10()).max(-60.0))
    }

    /// Microphones in `pactl list sources`; monitors (what the speakers play) are left out.
    pub(super) fn parse_sources(text: &str) -> Vec<InputDevice> {
        let mut found = Vec::new();
        let mut id = None;
        for line in text.lines() {
            if let Some(v) = line.strip_prefix("\tName: ") {
                id = Some(v.trim().to_string()).filter(|v| !v.ends_with(".monitor"));
            } else if let Some(v) = line.strip_prefix("\tDescription: ") {
                if let Some(id) = id.take() {
                    found.push(InputDevice { id, name: v.trim().to_string() });
                }
            }
        }
        found
    }
}

#[cfg(windows)]
mod capture {
    //! WASAPI, in the device's own format; mixed to mono and brought to 48 kHz here.
    use super::*;
    use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
    use cpal::{FromSample, SampleFormat, SizedSample};

    type Block = Result<(Vec<f32>, Duration), String>;

    pub fn run(device: Option<&str>, stop: &AtomicBool, sink: &mut Sink) -> Result<(), String> {
        let host = cpal::default_host();
        let device = match device {
            Some(id) => host.input_devices().map_err(|e| e.to_string())?.find(|d| device_id(d).as_deref() == Some(id)),
            None => host.default_input_device(),
        }
        .ok_or("no microphone found")?;
        let supported = device.default_input_config().map_err(|e| e.to_string())?;
        let rate = supported.sample_rate();
        let (tx, rx) = mpsc::channel::<Block>();
        let stream = match supported.sample_format() {
            SampleFormat::F32 => open::<f32>(&device, supported.config(), tx),
            SampleFormat::I16 => open::<i16>(&device, supported.config(), tx),
            SampleFormat::I24 => open::<cpal::I24>(&device, supported.config(), tx),
            SampleFormat::I32 => open::<i32>(&device, supported.config(), tx),
            f => Err(format!("unsupported microphone format {f}")),
        }?;
        stream.play().map_err(|e| e.to_string())?;
        let mut resampler = Resampler::new(rate);
        while !stop.load(Ordering::Relaxed) {
            match rx.recv_timeout(Duration::from_millis(100)) {
                Ok(Ok((samples, age))) => sink.push(&resampler.push(&samples), age)?,
                Ok(Err(e)) => return Err(e),
                Err(mpsc::RecvTimeoutError::Timeout) => {}
                Err(mpsc::RecvTimeoutError::Disconnected) => return Err("the microphone was disconnected".into()),
            }
        }
        Ok(())
    }

    fn open<T>(device: &cpal::Device, config: cpal::StreamConfig, tx: mpsc::Sender<Block>) -> Result<cpal::Stream, String>
    where
        T: SizedSample,
        f32: FromSample<T>,
    {
        let channels = config.channels.max(1) as usize;
        let errors = tx.clone();
        device
            .build_input_stream(
                config,
                move |data: &[T], info: &cpal::InputCallbackInfo| {
                    let ts = info.timestamp();
                    let age = ts.callback.duration_since(ts.capture);
                    let mono = data
                        .chunks_exact(channels)
                        .map(|f| f.iter().map(|&s| <f32 as FromSample<T>>::from_sample_(s)).sum::<f32>() / channels as f32)
                        .collect();
                    let _ = tx.send(Ok((mono, age)));
                },
                move |e: cpal::Error| {
                    // A dropout or a missing priority is no reason to end the recording.
                    if !matches!(e.kind(), cpal::ErrorKind::Xrun | cpal::ErrorKind::RealtimeDenied) {
                        let _ = errors.send(Err(e.to_string()));
                    }
                },
                None,
            )
            .map_err(|e| e.to_string())
    }

    fn device_id(d: &cpal::Device) -> Option<String> {
        d.id().ok().map(|id| id.to_string())
    }

    pub fn volume(_: Option<String>) -> Result<f64, String> {
        Err("set in the system's sound settings".into())
    }
    pub fn set_volume(_: Option<String>, _: f64) -> Result<(), String> {
        Err("set in the system's sound settings".into())
    }

    pub fn devices() -> Vec<InputDevice> {
        let Ok(list) = cpal::default_host().input_devices() else { return Vec::new() };
        list.filter_map(|d| Some(InputDevice { id: device_id(&d)?, name: d.description().ok()?.name().to_string() })).collect()
    }
}

#[cfg(not(any(target_os = "linux", windows)))]
mod capture {
    use super::*;
    pub fn run(_: Option<&str>, _: &AtomicBool, _: &mut Sink) -> Result<(), String> {
        Err("recording is not supported on this system".into())
    }
    pub fn volume(_: Option<String>) -> Result<f64, String> {
        Err("not supported".into())
    }
    pub fn set_volume(_: Option<String>, _: f64) -> Result<(), String> {
        Err("not supported".into())
    }
    pub fn devices() -> Vec<InputDevice> {
        Vec::new()
    }
}

/// Brings sound to 48 kHz by cubic interpolation (microphones are nearly always there already).
#[cfg_attr(not(windows), allow(dead_code))]
struct Resampler {
    step: f64,
    pos: f64,
    /// Input not used up yet, led by the samples the curve needs before the position.
    buf: Vec<f32>,
}

#[cfg_attr(not(windows), allow(dead_code))]
impl Resampler {
    fn new(rate: u32) -> Self {
        Resampler { step: rate as f64 / RATE as f64, pos: 1.0, buf: vec![0.0] }
    }

    fn push(&mut self, samples: &[f32]) -> Vec<f32> {
        if self.step == 1.0 {
            return samples.to_vec();
        }
        self.buf.extend_from_slice(samples);
        let mut out = Vec::with_capacity((samples.len() as f64 / self.step) as usize + 1);
        while self.pos as usize + 2 < self.buf.len() {
            let i = self.pos as usize;
            let t = (self.pos - i as f64) as f32;
            let (a, b, c, d) = (self.buf[i - 1], self.buf[i], self.buf[i + 1], self.buf[i + 2]);
            out.push(b + 0.5 * t * (c - a + t * (2.0 * a - 5.0 * b + 4.0 * c - d + t * (3.0 * (b - c) + d - a))));
            self.pos += self.step;
        }
        let used = (self.pos as usize - 1).min(self.buf.len());
        self.buf.drain(..used);
        self.pos -= used as f64;
        out
    }
}

/// Microphones to choose from; empty when they cannot be listed (the default one still works).
#[tauri::command]
pub async fn record_devices() -> Vec<InputDevice> {
    tauri::async_runtime::spawn_blocking(capture::devices).await.unwrap_or_default()
}

/// The microphone's sensitivity in dB (0 = the system's 100 %); an error where only the system's settings have it.
#[tauri::command]
pub async fn mic_volume(device: Option<String>) -> Result<f64, String> {
    tauri::async_runtime::spawn_blocking(move || capture::volume(device)).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn mic_set_volume(device: Option<String>, db: f64) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || capture::set_volume(device, db)).await.map_err(|e| e.to_string())?
}

/// Sends the microphone's levels to the page, recording nothing, until `mic_monitor_stop`.
/// (Not async, so that a start and a stop right after it run in that order.)
#[tauri::command]
pub fn mic_monitor_start(state: State<'_, MonitorState>, device: Option<String>, events: Channel<RecordEvent>) {
    let stop = Arc::new(AtomicBool::new(false));
    if let Ok(mut current) = state.0.lock() {
        if let Some(previous) = current.replace(stop.clone()) {
            previous.store(true, Ordering::Relaxed);
        }
    }
    std::thread::spawn(move || {
        let mut sink = Sink { wav: None, denoise: None, peak: 0.0, counted: 0, clipped: 0, events: events.clone(), started: None };
        if let Err(e) = capture::run(device.as_deref(), &stop, &mut sink) {
            let _ = events.send(RecordEvent::Failed(e));
        }
    });
}

#[tauri::command]
pub fn mic_monitor_stop(state: State<'_, MonitorState>) {
    if let Some(stop) = state.0.lock().ok().and_then(|mut s| s.take()) {
        stop.store(true, Ordering::Relaxed);
    }
}

/// Starts recording into a new file in `dir` (default: the app's own "recordings" folder) and
/// returns once sound is coming in.
#[tauri::command]
pub async fn record_start(
    app: AppHandle,
    state: State<'_, RecordState>,
    dir: Option<String>,
    name: String,
    device: Option<String>,
    denoise: bool,
    events: Channel<RecordEvent>,
) -> Result<Started, String> {
    if name.is_empty() || name.contains(['/', '\\', ':']) {
        return Err("invalid file name".into());
    }
    let dir = match dir {
        Some(d) if !d.is_empty() => PathBuf::from(d),
        _ => app.path().app_data_dir().map_err(|e| e.to_string())?.join("recordings"),
    };
    std::fs::create_dir_all(&dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    let path = dir.join(name);

    let (started_tx, started_rx) = mpsc::channel();
    let (done_tx, done_rx) = mpsc::channel();
    let stop = Arc::new(AtomicBool::new(false));
    {
        let mut active = state.0.lock().map_err(|e| e.to_string())?;
        if active.is_some() {
            return Err("already recording".into());
        }
        let wav = Wav::create(&path).map_err(|e| format!("{}: {e}", path.display()))?;
        let mut sink = Sink {
            wav: Some(wav),
            denoise: denoise.then(Denoiser::new),
            peak: 0.0,
            counted: 0,
            clipped: 0,
            events: events.clone(),
            started: Some(started_tx.clone()),
        };
        let stopped = stop.clone();
        std::thread::spawn(move || {
            let captured = capture::run(device.as_deref(), &stopped, &mut sink);
            let written = sink.finish();
            if let Err(e) = captured {
                // Before the first sound this fails the start; later it ends the recording.
                let _ = started_tx.send(Err(e.clone()));
                let _ = events.send(RecordEvent::Failed(e));
            }
            let _ = done_tx.send(written);
        });
        *active = Some(Active { stop: stop.clone(), path: path.clone(), done: done_rx });
    }

    let first = tauri::async_runtime::spawn_blocking(move || started_rx.recv_timeout(Duration::from_secs(8)))
        .await
        .map_err(|e| e.to_string())?
        .unwrap_or_else(|_| Err("the microphone gives no sound".into()));
    match first {
        Ok(started_at) => Ok(Started { path: path.to_string_lossy().into_owned(), started_at }),
        Err(e) => {
            stop.store(true, Ordering::Relaxed);
            if let Ok(mut active) = state.0.lock() {
                *active = None;
            }
            let _ = std::fs::remove_file(&path);
            Err(e)
        }
    }
}

/// Ends the recording and returns its length in seconds; `discard` throws the file away.
#[tauri::command]
pub async fn record_stop(state: State<'_, RecordState>, discard: bool) -> Result<f64, String> {
    let active = state.0.lock().map_err(|e| e.to_string())?.take().ok_or("not recording")?;
    active.stop.store(true, Ordering::Relaxed);
    tauri::async_runtime::spawn_blocking(move || {
        let written = active.done.recv_timeout(Duration::from_secs(5)).unwrap_or_else(|_| Err("the microphone does not respond".into()));
        if discard {
            let _ = std::fs::remove_file(&active.path);
            return Ok(0.0);
        }
        written
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A voice-like tone: harmonics of 150 Hz with a syllable rhythm.
    fn voice(n: usize) -> Vec<f32> {
        (0..n)
            .map(|i| {
                let t = i as f32 / RATE as f32;
                let env = (0.5 - 0.5 * (t * 4.0 * std::f32::consts::TAU).cos()).powi(2);
                (1..12).map(|h| (t * 150.0 * h as f32 * std::f32::consts::TAU).sin() / h as f32).sum::<f32>() * 0.15 * env
            })
            .collect()
    }

    fn noise(n: usize) -> Vec<f32> {
        let mut x = 0x1234_5678u32;
        (0..n)
            .map(|_| {
                x ^= x << 13;
                x ^= x >> 17;
                x ^= x << 5;
                (x as f32 / u32::MAX as f32 - 0.5) * 0.04
            })
            .collect()
    }

    fn denoised(input: &[f32]) -> Vec<f32> {
        let mut d = Denoiser::new();
        let mut out = Vec::new();
        for block in input.chunks(700) {
            out.extend(d.push(block));
        }
        out.extend(d.finish());
        out
    }

    fn rms(s: &[f32]) -> f32 {
        (s.iter().map(|v| v * v).sum::<f32>() / s.len() as f32).sqrt()
    }

    #[test]
    fn denoising_keeps_length_and_timing() {
        for n in [100, FRAME, 1000, 96_123] {
            assert_eq!(denoised(&voice(n)).len(), n);
        }
        let input = voice(96_000);
        let out = denoised(&input);
        let score = |lag: i32| -> f32 { (24_000..72_000).map(|i| input[i] * out[(i as i32 + lag) as usize]).sum() };
        let best = (-600..=600).max_by(|a, b| score(*a).total_cmp(&score(*b))).unwrap();
        assert!(best.abs() <= 2, "shifted by {best} samples");
    }

    #[test]
    fn denoising_takes_out_background_noise() {
        // Weighted to the lows, like a fan or a computer.
        let mut low = 0.0f32;
        let fan = |v: f32| {
            low += 0.05 * (v - low);
            low * 5.0
        };
        let input: Vec<f32> = noise(4 * RATE as usize).into_iter().map(fan).collect();
        let out = denoised(&input);
        let tail = 2 * RATE as usize..;
        let left = rms(&out[tail.clone()]) / rms(&input[tail]);
        assert!(left < 0.03, "{left} of the noise is left");
    }

    #[test]
    fn wav_is_complete_and_readable() {
        let path = std::env::temp_dir().join(format!("videoedit_rec_{}.wav", std::process::id()));
        let mut wav = Wav::create(&path).unwrap();
        wav.write(&voice(1000)).unwrap();
        wav.update_header().unwrap();
        wav.write(&voice(500)).unwrap();
        wav.update_header().unwrap();
        let data = std::fs::read(&path).unwrap();
        let _ = std::fs::remove_file(&path);
        assert_eq!(data.len(), 44 + 1500 * 3);
        assert_eq!(u32::from_le_bytes(data[40..44].try_into().unwrap()), 4500);
    }

    #[test]
    fn resampling_keeps_pitch_and_length() {
        let mut r = Resampler::new(44_100);
        let input: Vec<f32> = (0..44_100).map(|i| (i as f32 / 44_100.0 * 440.0 * std::f32::consts::TAU).sin()).collect();
        let out: Vec<f32> = input.chunks(441).flat_map(|c| r.push(c)).collect();
        assert!((out.len() as i32 - 48_000).abs() < 5, "{}", out.len());
        for (i, v) in out.iter().enumerate() {
            let want = (i as f32 / 48_000.0 * 440.0 * std::f32::consts::TAU).sin();
            assert!((v - want).abs() < 0.01, "{i}: {v} {want}");
        }
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn reads_the_input_volume() {
        let text = "Volume: front-left: 65536 / 100% / 0.00 dB,   front-right: 35466 /  54% / -16.00 dB\n        balance -0.46\n";
        assert_eq!(capture::parse_volume(text), Some(0.0));
        let quiet = "Volume: mono: 35466 /  54% / -16,00 dB\n        balance 0,00\n";
        assert!((capture::parse_volume(quiet).unwrap() + 16.0).abs() < 0.01);
        assert_eq!(capture::parse_volume("Volume: mono: 0 / 0% / -inf dB"), Some(-60.0));
        assert_eq!(capture::parse_volume("nothing"), None);
    }

    #[test]
    fn reports_an_overdriven_microphone_once() {
        let sent = Arc::new(Mutex::new(Vec::new()));
        let log = sent.clone();
        let events = Channel::new(move |body| {
            if let tauri::ipc::InvokeResponseBody::Json(s) = body {
                log.lock().unwrap().push(s);
            }
            Ok(())
        });
        let mut sink = Sink { wav: None, denoise: None, peak: 0.0, counted: 0, clipped: 0, events, started: None };
        let clipped = || sent.lock().unwrap().iter().filter(|s| s.contains("clipped")).count();
        sink.push(&voice(9600), Duration::ZERO).unwrap();
        assert_eq!(clipped(), 0);
        for _ in 0..3 {
            let loud: Vec<f32> = voice(9600).iter().map(|v| (v * 20.0).clamp(-1.0, 1.0)).collect();
            sink.push(&loud, Duration::ZERO).unwrap();
        }
        assert_eq!(clipped(), 1);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn lists_microphones_without_monitors() {
        let text = "Source #1\n\tState: IDLE\n\tName: out.monitor\n\tDescription: Monitor of Speakers\nSource #2\n\tName: mic\n\tDescription: Built-in Mic\n";
        let found = capture::parse_sources(text);
        assert_eq!(found.len(), 1);
        assert_eq!((found[0].id.as_str(), found[0].name.as_str()), ("mic", "Built-in Mic"));
    }
}
