import { invoke } from "@tauri-apps/api/core";
import { loadSettings } from "./settings";
import { Priority, Task, Topic, newTask, newTopic } from "./notes";

/** Transcribes recorded audio (base64) to text via OpenAI. */
export async function transcribeAudio(
  base64: string,
  filename: string
): Promise<string> {
  const s = loadSettings();
  return invoke<string>("transcribe_audio", {
    apiKey: s.openaiKey,
    model: s.openaiModel,
    audioBase64: base64,
    filename,
    language: s.language || null,
  });
}

const ORGANIZE_SYSTEM = `Você organiza despejos de ideias em português informal do Brasil em um roadmap de tarefas.
Receba o texto do usuário e devolva SOMENTE um JSON válido neste formato exato:
{"topics":[{"title":"Tópico curto","tasks":[{"text":"tarefa objetiva","priority":"alta"}]}]}
Regras:
- Agrupe por assunto. O título do tópico deve ser curto (1 a 3 palavras), ex: "Diamond", "Bugs", "Notas".
- Cada tarefa deve ser objetiva e clara; reescreva a fala solta de forma limpa e direta.
- priority pode ser "alta", "media", "baixa" ou "normal". Use "alta" quando a pessoa disser que é prioridade, urgente ou importante; senão use "normal".
- Não invente tarefas que a pessoa não mencionou.
- Mantenha o português. Responda APENAS com o JSON, sem texto extra.`;

const VALID: Priority[] = ["alta", "media", "baixa", "normal"];

/** Sends a brain dump to the AI and returns structured topics + tasks. */
export async function organizeIntoTopics(text: string): Promise<Topic[]> {
  const s = loadSettings();
  const content = await invoke<string>("ai_chat", {
    apiKey: s.openaiKey,
    model: "gpt-4o-mini",
    system: ORGANIZE_SYSTEM,
    user: text,
    jsonMode: true,
  });

  let parsed: any;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error("A IA não retornou um formato válido.");
  }

  const rawTopics = Array.isArray(parsed?.topics) ? parsed.topics : [];
  return rawTopics.map((t: any) => {
    const topic = newTopic(String(t?.title ?? "Tópico").trim() || "Tópico");
    const tasks = Array.isArray(t?.tasks) ? t.tasks : [];
    topic.tasks = tasks
      .map((task: any) => {
        const txt = String(task?.text ?? "").trim();
        if (!txt) return null;
        const p: Priority = VALID.includes(task?.priority) ? task.priority : "normal";
        return newTask(txt, p);
      })
      .filter((t: Task | null): t is Task => t !== null);
    return topic;
  });
}
