mod export;
// FFmpeg access, the media cache and the video frame index are shared with SlideEdit (edit-shared).
pub(crate) use edit_shared::ffmpeg;
mod frame_server;
mod media;
mod recorder;
use edit_shared::{session, video_index};

use tauri::{AppHandle, Manager};

#[tauri::command]
async fn read_text_file(path: String) -> Result<String, String> {
    std::fs::read_to_string(&path).map_err(|e| format!("{path}: {e}"))
}

/// Writes via a temporary file so a crash never leaves a half-written project.
#[tauri::command]
async fn write_text_file(path: String, contents: String) -> Result<(), String> {
    edit_shared::files::write_text(&path, &contents)
}

/// Decodes a percent-encoded header value (encodeURIComponent on the web side).
fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// Saves an image pasted from the clipboard (raw IPC body) and returns its path.
/// Goes to the `x-dir` header folder (next to the project) or the app's own "pasted" folder.
#[tauri::command]
async fn save_pasted_image(app: AppHandle, request: tauri::ipc::Request<'_>) -> Result<String, String> {
    let tauri::ipc::InvokeBody::Raw(data) = request.body() else {
        return Err("expected raw image bytes".into());
    };
    let header = |k: &str| request.headers().get(k).and_then(|v| v.to_str().ok()).map(percent_decode);
    let name = header("x-name").filter(|n| !n.is_empty() && !n.contains(['/', '\\', ':'])).ok_or("missing file name")?;
    let dir = match header("x-dir") {
        Some(d) if !d.is_empty() => std::path::PathBuf::from(d),
        _ => app.path().app_data_dir().map_err(|e| e.to_string())?.join("pasted"),
    };
    std::fs::create_dir_all(&dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    let path = dir.join(name);
    std::fs::write(&path, data).map_err(|e| format!("{}: {e}", path.display()))?;
    Ok(path.to_string_lossy().into_owned())
}

/// The image in the system clipboard as PNG bytes (empty when there is none). Linux only:
/// WebKitGTK leaves images out of the page's paste event, so they are read from GTK here.
#[tauri::command]
async fn clipboard_image(app: AppHandle) -> Result<tauri::ipc::Response, String> {
    #[cfg(target_os = "linux")]
    {
        let (tx, rx) = std::sync::mpsc::channel::<Vec<u8>>();
        app.run_on_main_thread(move || {
            let clipboard = gtk::Clipboard::get(&gtk::gdk::SELECTION_CLIPBOARD);
            if !clipboard.wait_is_image_available() {
                let _ = tx.send(Vec::new());
                return;
            }
            clipboard.request_image(move |_, image| {
                let png = image.and_then(|p| p.save_to_bufferv("png", &[]).ok()).unwrap_or_default();
                let _ = tx.send(png);
            });
        })
        .map_err(|e| e.to_string())?;
        let png = tauri::async_runtime::spawn_blocking(move || rx.recv_timeout(std::time::Duration::from_secs(5)).unwrap_or_default())
            .await
            .map_err(|e| e.to_string())?;
        return Ok(tauri::ipc::Response::new(png));
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = app;
        Ok(tauri::ipc::Response::new(Vec::new()))
    }
}

/// False when the file exists but cannot be written, e.g. it is open in a player
/// (Windows locks it). Opening without truncating leaves its contents alone.
#[tauri::command]
fn file_writable(path: String) -> bool {
    let p = std::path::Path::new(&path);
    !p.exists() || std::fs::OpenOptions::new().write(true).open(p).is_ok()
}

#[tauri::command]
fn file_exists(path: String) -> bool {
    std::path::Path::new(&path).exists()
}

/// Opens Explorer with the file selected.
#[tauri::command]
fn reveal_in_explorer(path: String) -> Result<(), String> {
    #[cfg(windows)]
    {
        std::process::Command::new("explorer")
            .arg(format!("/select,{path}"))
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(not(windows))]
    {
        let dir = std::path::Path::new(&path).parent().unwrap_or(std::path::Path::new("."));
        std::process::Command::new("xdg-open").arg(dir).spawn().map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Development self-test: `VIDEOEDIT_SELFTEST` points at a JSON job the frontend runs on start.
#[tauri::command]
fn selftest_config() -> Option<String> {
    let path = std::env::var("VIDEOEDIT_SELFTEST").ok()?;
    std::fs::read_to_string(path).ok()
}

#[tauri::command]
fn selftest_report(app: AppHandle, report: String) {
    if let Ok(path) = std::env::var("VIDEOEDIT_SELFTEST") {
        let _ = std::fs::write(format!("{path}.report.txt"), report);
    }
    app.exit(0);
}

/// A window the page opened with `window.open` (the undocked viewer). It shares the page's
/// scripts, so the live preview can be drawn into it.
fn popout_window(app: &AppHandle, features: tauri::webview::NewWindowFeatures) -> tauri::webview::NewWindowResponse<tauri::Wry> {
    static COUNT: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
    let label = format!("popout-{}", COUNT.fetch_add(1, std::sync::atomic::Ordering::Relaxed));
    let built = tauri::WebviewWindowBuilder::new(app, label, tauri::WebviewUrl::External("about:blank".parse().expect("valid url")))
        .window_features(features)
        .title("VideoEdit")
        .min_inner_size(320.0, 240.0)
        .build();
    match built {
        Ok(window) => tauri::webview::NewWindowResponse::Create { window },
        Err(_) => tauri::webview::NewWindowResponse::Deny,
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // WebKitGTK's DMABUF renderer draws on the integrated Intel GPU, where its compositor thread
    // has hung the i915 driver (whole screen frozen for ~30 s). Without it WebKit draws through
    // the display's own GL. Set before any thread exists; a value set by the user wins.
    #[cfg(target_os = "linux")]
    if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
        std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
    }
    // Video is decoded in software (libav), never by a GPU decoder:
    // - NVIDIA's (NVDEC) stay listed by GStreamer once scanned with CUDA working; when CUDA is not
    //   available at that moment (e.g. after suspend) they cannot be created and WebKit does not
    //   fall back, so no video decodes at all;
    // - Intel's (VA-API, Quick Sync, MSDK) rank above the software decoder and were in use when
    //   renders came out with a stretch of an earlier picture in place of the right frames. They
    //   hand out a few shared GPU surfaces; the software decoder returns each frame's own pixels,
    //   the same on every run.
    // A value set by the user wins.
    #[cfg(target_os = "linux")]
    if std::env::var_os("GST_PLUGIN_FEATURE_RANK").is_none() {
        let codecs = ["h264", "h265", "av1", "vp9", "vp8", "mpeg2", "jpeg"];
        let mut off: Vec<String> = Vec::new();
        for c in codecs {
            for family in ["nv", "va", "vaapi", "qsv", "msdk"] {
                off.push(format!("{family}{c}dec:NONE"));
            }
        }
        for d in ["nvh264sldec", "nvh265sldec", "nvmpeg2videodec", "nvmpeg4videodec", "nvmpegvideodec", "vaapidecodebin", "vaapimpeg2dec", "msdkmjpegdec", "msdkvc1dec"] {
            off.push(format!("{d}:NONE"));
        }
        std::env::set_var("GST_PLUGIN_FEATURE_RANK", off.join(","));
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(export::ExportState::default())
        .manage(recorder::RecordState::default())
        .manage(recorder::MonitorState::default())
        .setup(|app| {
            // Self-test runs keep their recovery copy apart, so they never touch the user's.
            let sub = if std::env::var_os("VIDEOEDIT_SELFTEST").is_some() { "autosave-selftest" } else { "autosave" };
            app.manage(session::Session::start(app.path().app_data_dir().map(|d| d.join(sub)).map_err(|e| e.to_string()), &["vproj", "vpj"]));
            // The main window is built here so it may open the viewer in a window of its own.
            let config = app.config().app.windows.first().cloned().ok_or("no window config")?;
            let handle = app.handle().clone();
            tauri::WebviewWindowBuilder::from_config(app.handle(), &config)?
                .on_new_window(move |_url, features| popout_window(&handle, features))
                .build()?;
            // Warm the encoder cache so the Deliver page opens instantly.
            std::thread::spawn(media::available_encoders);
            frame_server::start(app.handle().clone())?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            read_text_file,
            write_text_file,
            file_exists,
            file_writable,
            save_pasted_image,
            clipboard_image,
            session::autosave_write,
            session::autosave_read,
            session::autosave_clear,
            session::autosave_waiting,
            session::session_project,
            session::open_elsewhere,
            session::startup_file,
            reveal_in_explorer,
            selftest_config,
            selftest_report,
            media::probe_media,
            media::media_thumbnail,
            media::detect_encoders,
            media::optimize_media,
            media::media_waveform,
            media::audio_peak,
            media::audio_chunk,
            media::audio_levels,
            media::audio_peaks,
            media::reverse_media,
            video_index::video_index,
            video_index::read_file_span,
            export::export_start,
            export::export_frame,
            export::export_finish,
            export::export_cancel,
            export::loudness_filter,
            frame_server::frame_server,
            recorder::record_devices,
            recorder::mic_volume,
            recorder::mic_set_volume,
            recorder::mic_monitor_start,
            recorder::mic_monitor_stop,
            recorder::record_start,
            recorder::record_stop,
            edit_shared::fonts::system_fonts,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

// Windows-only so far: the one test below needs Windows file sharing modes.
#[cfg(all(test, windows))]
mod tests {
    use super::*;

    #[test]
    fn locked_file_is_not_writable() {
        use std::os::windows::fs::OpenOptionsExt;
        let path = std::env::temp_dir().join("videoedit_locked_test.mp4");
        std::fs::write(&path, b"x").unwrap();
        let p = path.to_string_lossy().into_owned();
        assert!(file_writable(p.clone()));
        // Like a video player: open for reading, sharing reads only.
        let held = std::fs::OpenOptions::new().read(true).share_mode(1).open(&path).unwrap();
        assert!(!file_writable(p.clone()));
        drop(held);
        assert!(file_writable(p.clone()));
        assert!(file_writable(format!("{p}.missing")));
        let _ = std::fs::remove_file(&path);
    }
}
