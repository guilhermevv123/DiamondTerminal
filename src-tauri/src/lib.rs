mod pty;
mod transcribe;
mod ai;

use base64::Engine;
use pty::PtyManager;
use tauri::{Manager, State};

/// Saves a pasted/clipboard image to a temp file and returns its absolute path,
/// so the path can be handed to a terminal agent (which reads images by path).
#[tauri::command]
fn save_image(base64_data: String, ext: String) -> Result<String, String> {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(base64_data.as_bytes())
        .map_err(|e| format!("imagem inválida: {e}"))?;

    let safe_ext = ext.trim().trim_start_matches('.').to_lowercase();
    let safe_ext = if safe_ext.is_empty() { "png".to_string() } else { safe_ext };

    let mut dir = std::env::temp_dir();
    dir.push("diamond-terminal-images");
    std::fs::create_dir_all(&dir).map_err(|e| format!("não criou pasta: {e}"))?;

    let ts = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let path = dir.join(format!("img-{ts}.{safe_ext}"));

    std::fs::write(&path, &bytes).map_err(|e| format!("não salvou: {e}"))?;
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
fn create_terminal(
    app: tauri::AppHandle,
    manager: State<PtyManager>,
    id: String,
    cols: u16,
    rows: u16,
    cwd: Option<String>,
    command: Option<String>,
) -> Result<(), String> {
    manager.spawn(app, id, cols, rows, cwd, command)
}

#[tauri::command]
fn write_terminal(manager: State<PtyManager>, id: String, data: String) -> Result<(), String> {
    manager.write(&id, &data)
}

#[tauri::command]
fn resize_terminal(
    manager: State<PtyManager>,
    id: String,
    cols: u16,
    rows: u16,
) -> Result<(), String> {
    manager.resize(&id, cols, rows)
}

#[tauri::command]
fn close_terminal(manager: State<PtyManager>, id: String) -> Result<(), String> {
    manager.close(&id)
}

#[tauri::command]
async fn transcribe_audio(
    api_key: String,
    model: String,
    audio_base64: String,
    filename: String,
    language: Option<String>,
) -> Result<String, String> {
    transcribe::transcribe(api_key, model, audio_base64, filename, language).await
}

#[tauri::command]
async fn ai_chat(
    api_key: String,
    model: String,
    system: String,
    user: String,
    json_mode: bool,
) -> Result<String, String> {
    ai::chat(api_key, model, system, user, json_mode).await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .manage(PtyManager::new())
        .invoke_handler(tauri::generate_handler![
            create_terminal,
            write_terminal,
            resize_terminal,
            close_terminal,
            transcribe_audio,
            save_image,
            ai_chat
        ])
        .setup(|app| {
            #[cfg(debug_assertions)]
            {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window;
                }
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
