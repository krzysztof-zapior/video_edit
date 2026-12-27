//! Loopback WebSocket that carries raw export frames from the WebView.
//!
//! Tauri IPC tops out around 70 MB/s on WebView2, while a 1080p RGBA frame is
//! 8 MB. A local socket moves the same data an order of magnitude faster. Each
//! binary message is one frame; the server answers "ok" or "err:<reason>" once
//! the frame is queued, which gives the sender back-pressure.

use std::collections::hash_map::RandomState;
use std::hash::{BuildHasher, Hasher};
use std::net::{TcpListener, TcpStream};
use std::sync::OnceLock;

use serde::Serialize;
use tauri::{AppHandle, Manager};
use tungstenite::handshake::server::{ErrorResponse, Request, Response};
use tungstenite::Message;

use crate::export::{push_frame, ExportState};

#[derive(Serialize, Clone)]
pub struct FrameServer {
    port: u16,
    token: String,
}

static SERVER: OnceLock<FrameServer> = OnceLock::new();

/// Per-process random token so other local programs cannot inject frames.
fn random_token() -> String {
    let a = RandomState::new().build_hasher().finish();
    let mut h = RandomState::new().build_hasher();
    h.write_u64(a ^ std::process::id() as u64);
    format!("{a:016x}{:016x}", h.finish())
}

pub fn start(app: AppHandle) -> std::io::Result<()> {
    let listener = TcpListener::bind("127.0.0.1:0")?;
    let server = FrameServer {
        port: listener.local_addr()?.port(),
        token: random_token(),
    };
    let token = server.token.clone();
    let _ = SERVER.set(server);
    std::thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let app = app.clone();
            let token = token.clone();
            std::thread::spawn(move || serve(stream, &app, &token));
        }
    });
    Ok(())
}

fn serve(stream: TcpStream, app: &AppHandle, token: &str) {
    let _ = stream.set_nodelay(true);
    let expected = format!("/{token}");
    let check = |req: &Request, resp: Response| -> Result<Response, ErrorResponse> {
        if req.uri().path() == expected {
            Ok(resp)
        } else {
            let mut err = ErrorResponse::new(Some("forbidden".into()));
            *err.status_mut() = tungstenite::http::StatusCode::FORBIDDEN;
            Err(err)
        }
    };
    let Ok(mut ws) = tungstenite::accept_hdr(stream, check) else { return };
    let state = app.state::<ExportState>();
    loop {
        let reply = match ws.read() {
            Ok(Message::Binary(data)) => match push_frame(&state, data.to_vec()) {
                Ok(()) => "ok".to_string(),
                Err(e) => format!("err:{e}"),
            },
            Ok(Message::Close(_)) | Err(_) => return,
            Ok(_) => continue,
        };
        if ws.send(Message::Text(reply.into())).is_err() {
            return;
        }
    }
}

#[tauri::command]
pub fn frame_server() -> Option<FrameServer> {
    SERVER.get().cloned()
}
