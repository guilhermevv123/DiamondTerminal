/// Built-in key, injected at build time (see transcribe.rs). Empty in Git.
const DEFAULT_OPENAI_KEY: &str = match option_env!("DIAMOND_OPENAI_KEY") {
    Some(k) => k,
    None => "",
};

/// Calls OpenAI chat completions and returns the assistant's text reply.
pub async fn chat(
    api_key: String,
    model: String,
    system: String,
    user: String,
    json_mode: bool,
) -> Result<String, String> {
    let key = if api_key.trim().is_empty() {
        DEFAULT_OPENAI_KEY.to_string()
    } else {
        api_key
    };
    if key.trim().is_empty() {
        return Err("Chave da OpenAI não configurada.".into());
    }
    let model = if model.trim().is_empty() {
        "gpt-4o-mini".to_string()
    } else {
        model
    };

    let mut body = serde_json::json!({
        "model": model,
        "temperature": 0.3,
        "messages": [
            { "role": "system", "content": system },
            { "role": "user", "content": user }
        ]
    });
    if json_mode {
        body["response_format"] = serde_json::json!({ "type": "json_object" });
    }

    let client = reqwest::Client::new();
    let resp = client
        .post("https://api.openai.com/v1/chat/completions")
        .bearer_auth(key)
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("falha de rede: {e}"))?;

    let status = resp.status();
    let text = resp.text().await.map_err(|e| e.to_string())?;
    if !status.is_success() {
        let v: serde_json::Value = serde_json::from_str(&text).unwrap_or_default();
        let msg = v["error"]["message"].as_str().unwrap_or(&text).to_string();
        return Err(format!("OpenAI {}: {}", status.as_u16(), msg));
    }

    let v: serde_json::Value =
        serde_json::from_str(&text).map_err(|e| format!("resposta inválida: {e}"))?;
    let content = v["choices"][0]["message"]["content"]
        .as_str()
        .ok_or("resposta vazia")?
        .to_string();
    Ok(content)
}
