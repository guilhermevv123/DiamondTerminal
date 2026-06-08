use base64::Engine;
use serde::Deserialize;

#[derive(Deserialize)]
struct TranscriptionResponse {
    text: String,
}

#[derive(Deserialize)]
struct OpenAiError {
    error: OpenAiErrorBody,
}

#[derive(Deserialize)]
struct OpenAiErrorBody {
    message: String,
}

/// Built-in API key, injected at build time from the DIAMOND_OPENAI_KEY env
/// var (set locally in src-tauri/.cargo/config.toml, which is gitignored). It
/// is empty when that var is not set, so the source in Git carries no secret.
const DEFAULT_OPENAI_KEY: &str = match option_env!("DIAMOND_OPENAI_KEY") {
    Some(k) => k,
    None => "",
};

/// Sends base64-encoded audio to OpenAI's transcription endpoint and returns
/// the recognized text. The API key never touches disk on the Rust side.
pub async fn transcribe(
    api_key: String,
    model: String,
    audio_base64: String,
    filename: String,
    language: Option<String>,
) -> Result<String, String> {
    // Fall back to the built-in key when the user leaves the field empty.
    let api_key = if api_key.trim().is_empty() {
        DEFAULT_OPENAI_KEY.to_string()
    } else {
        api_key
    };
    let model = if model.trim().is_empty() {
        "gpt-4o-mini-transcribe".to_string()
    } else {
        model
    };

    let bytes = base64::engine::general_purpose::STANDARD
        .decode(audio_base64.as_bytes())
        .map_err(|e| format!("áudio inválido: {e}"))?;

    let mime = if filename.ends_with(".wav") {
        "audio/wav"
    } else {
        "audio/webm"
    };

    let part = reqwest::multipart::Part::bytes(bytes)
        .file_name(filename)
        .mime_str(mime)
        .map_err(|e| e.to_string())?;

    let mut form = reqwest::multipart::Form::new()
        .text("model", model)
        .text("response_format", "json")
        .part("file", part);
    if let Some(lang) = language {
        if !lang.trim().is_empty() {
            form = form.text("language", lang);
        }
    }

    let client = reqwest::Client::new();
    let resp = client
        .post("https://api.openai.com/v1/audio/transcriptions")
        .bearer_auth(api_key)
        .multipart(form)
        .send()
        .await
        .map_err(|e| format!("falha de rede: {e}"))?;

    let status = resp.status();
    let body = resp.text().await.map_err(|e| e.to_string())?;

    if !status.is_success() {
        // Try to surface OpenAI's error message.
        if let Ok(err) = serde_json::from_str::<OpenAiError>(&body) {
            return Err(format!("OpenAI {}: {}", status.as_u16(), err.error.message));
        }
        return Err(format!("OpenAI {}: {}", status.as_u16(), body));
    }

    let parsed: TranscriptionResponse =
        serde_json::from_str(&body).map_err(|e| format!("resposta inválida: {e}"))?;
    Ok(parsed.text)
}
