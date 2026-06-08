use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::{Arc, Mutex};

use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use serde::Serialize;
use tauri::{AppHandle, Emitter};

/// Payload streamed to the frontend for every chunk of terminal output.
#[derive(Clone, Serialize)]
pub struct PtyOutput {
    pub id: String,
    pub data: String,
}

/// Notifies the frontend when a shell process exits.
#[derive(Clone, Serialize)]
pub struct PtyExit {
    pub id: String,
}

/// A single live terminal session: the writer to send keystrokes, the master
/// handle to resize, and the child handle to kill it on close.
struct PtySession {
    writer: Box<dyn Write + Send>,
    master: Box<dyn MasterPty + Send>,
    child: Box<dyn Child + Send + Sync>,
}

/// Shared, thread-safe registry of every open terminal keyed by its id.
#[derive(Default, Clone)]
pub struct PtyManager {
    sessions: Arc<Mutex<HashMap<String, PtySession>>>,
}

impl PtyManager {
    pub fn new() -> Self {
        Self::default()
    }

    /// Spawns the user's login shell inside a fresh PTY and starts a reader
    /// thread that forwards output to the frontend via Tauri events.
    pub fn spawn(
        &self,
        app: AppHandle,
        id: String,
        cols: u16,
        rows: u16,
        cwd: Option<String>,
        command: Option<String>,
    ) -> Result<(), String> {
        let pty_system = native_pty_system();
        let pair = pty_system
            .openpty(PtySize {
                rows,
                cols,
                pixel_width: 0,
                pixel_height: 0,
            })
            .map_err(|e| format!("openpty failed: {e}"))?;

        // Pick the user's shell, falling back to a sensible default.
        let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".to_string());
        let mut cmd = CommandBuilder::new(shell.clone());

        // If a startup command is set, the shell is born running it as a login
        // interactive shell. When the command exits, `exec` drops the user into
        // a fresh interactive shell. This is far more reliable than typing the
        // command into the PTY after the fact (which raced shell startup and got
        // lost in some terminals).
        let startup = command.and_then(|c| {
            let t = c.trim().to_string();
            if t.is_empty() {
                None
            } else {
                Some(t)
            }
        });
        if let Some(c) = startup {
            cmd.arg("-l");
            cmd.arg("-i");
            cmd.arg("-c");
            cmd.arg(format!("{c}; exec {shell} -l -i"));
        }

        cmd.env("TERM", "xterm-256color");

        // Use the configured folder if it exists, otherwise the home directory.
        let dir = cwd
            .filter(|p| !p.trim().is_empty() && std::path::Path::new(p).is_dir())
            .or_else(|| std::env::var("HOME").ok());
        if let Some(dir) = dir {
            cmd.cwd(dir);
        }

        let child = pair
            .slave
            .spawn_command(cmd)
            .map_err(|e| format!("spawn failed: {e}"))?;

        // Reader: clone the master's reader and stream bytes to the UI.
        let mut reader = pair
            .master
            .try_clone_reader()
            .map_err(|e| format!("clone reader failed: {e}"))?;
        let writer = pair
            .master
            .take_writer()
            .map_err(|e| format!("take writer failed: {e}"))?;

        // The reader thread does nothing but pull bytes as fast as the shell
        // produces them and hand them to the flusher over a channel. This keeps
        // the PTY drained (the shell never blocks on a full buffer = full speed).
        let (tx, rx) = std::sync::mpsc::channel::<Vec<u8>>();
        std::thread::spawn(move || {
            let mut buf = [0u8; 65536];
            loop {
                match reader.read(&mut buf) {
                    Ok(0) => break, // EOF: shell exited
                    Ok(n) => {
                        if tx.send(buf[..n].to_vec()).is_err() {
                            break;
                        }
                    }
                    Err(_) => break,
                }
            }
            // Dropping tx signals the flusher that the stream ended.
        });

        // The flusher coalesces bursts into a single IPC message per ~8ms so a
        // flood of output (e.g. several agents at once) can't drown the renderer
        // in millions of tiny events, which is what caused the freezing.
        let flush_id = id.clone();
        let flush_app = app.clone();
        std::thread::spawn(move || {
            use std::sync::mpsc::RecvTimeoutError;
            use std::time::Duration;

            let mut leftover: Vec<u8> = Vec::new();

            let emit = |buf: &[u8], leftover: &mut Vec<u8>, app: &AppHandle| {
                if buf.is_empty() {
                    return;
                }
                // Carry any trailing incomplete UTF-8 bytes to the next flush so
                // multi-byte chars (emoji, acentos) never break across messages.
                let mut combined = std::mem::take(leftover);
                combined.extend_from_slice(buf);
                let text = match std::str::from_utf8(&combined) {
                    Ok(s) => {
                        let owned = s.to_string();
                        owned
                    }
                    Err(e) => {
                        let valid = e.valid_up_to();
                        let s = unsafe { std::str::from_utf8_unchecked(&combined[..valid]) }
                            .to_string();
                        *leftover = combined[valid..].to_vec();
                        s
                    }
                };
                if !text.is_empty() {
                    let _ = app.emit(
                        "pty://output",
                        PtyOutput {
                            id: flush_id.clone(),
                            data: text,
                        },
                    );
                }
            };

            let mut pending: Vec<u8> = Vec::with_capacity(131072);
            loop {
                match rx.recv_timeout(Duration::from_millis(8)) {
                    Ok(chunk) => {
                        pending.extend_from_slice(&chunk);
                        // Drain everything already queued so a burst becomes one flush.
                        while let Ok(more) = rx.try_recv() {
                            pending.extend_from_slice(&more);
                            if pending.len() >= 1_048_576 {
                                break;
                            }
                        }
                        emit(&pending, &mut leftover, &flush_app);
                        pending.clear();
                    }
                    Err(RecvTimeoutError::Timeout) => {
                        if !pending.is_empty() {
                            emit(&pending, &mut leftover, &flush_app);
                            pending.clear();
                        }
                    }
                    Err(RecvTimeoutError::Disconnected) => {
                        if !pending.is_empty() {
                            emit(&pending, &mut leftover, &flush_app);
                        }
                        break;
                    }
                }
            }
            let _ = flush_app.emit("pty://exit", PtyExit { id: flush_id.clone() });
        });

        let session = PtySession {
            writer,
            master: pair.master,
            child,
        };
        self.sessions
            .lock()
            .unwrap()
            .insert(id, session);
        Ok(())
    }

    pub fn write(&self, id: &str, data: &str) -> Result<(), String> {
        let mut sessions = self.sessions.lock().unwrap();
        if let Some(session) = sessions.get_mut(id) {
            session
                .writer
                .write_all(data.as_bytes())
                .map_err(|e| format!("write failed: {e}"))?;
            session.writer.flush().ok();
            Ok(())
        } else {
            Err(format!("terminal {id} not found"))
        }
    }

    pub fn resize(&self, id: &str, cols: u16, rows: u16) -> Result<(), String> {
        let sessions = self.sessions.lock().unwrap();
        if let Some(session) = sessions.get(id) {
            session
                .master
                .resize(PtySize {
                    rows,
                    cols,
                    pixel_width: 0,
                    pixel_height: 0,
                })
                .map_err(|e| format!("resize failed: {e}"))?;
            Ok(())
        } else {
            Err(format!("terminal {id} not found"))
        }
    }

    pub fn close(&self, id: &str) -> Result<(), String> {
        let mut sessions = self.sessions.lock().unwrap();
        if let Some(mut session) = sessions.remove(id) {
            let _ = session.child.kill();
        }
        Ok(())
    }
}
