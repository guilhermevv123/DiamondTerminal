import { useEffect, useRef, useState } from "react";
import {
  loadNotes,
  newGroup,
  newTask,
  newTopic,
  NotesData,
  Priority,
  saveNotes,
  Task,
  Topic,
} from "../lib/notes";
import { organizeIntoTopics, transcribeAudio } from "../lib/openai";
import { Recorder } from "../lib/recorder";

interface Props {
  onClose: () => void;
}

type AiState = "idle" | "recording" | "transcribing" | "organizing";

const PRIORITY_CYCLE: Priority[] = ["normal", "alta", "media", "baixa"];
const PRIORITY_LABEL: Record<Priority, string> = {
  alta: "Alta",
  media: "Média",
  baixa: "Baixa",
  normal: "—",
};

export default function NotesPanel({ onClose }: Props) {
  const [data, setData] = useState<NotesData>(() => loadNotes());
  const [renaming, setRenaming] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [ai, setAi] = useState<AiState>("idle");
  const [error, setError] = useState<string | null>(null);
  const recorderRef = useRef<Recorder | null>(null);
  const saveTimer = useRef<number | null>(null);

  useEffect(() => {
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => saveNotes(data), 250);
    return () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
    };
  }, [data]);

  const active =
    data.groups.find((g) => g.id === data.activeId) ?? data.groups[0];

  // ---- group ops -----------------------------------------------------------
  const addGroup = () => {
    const g = newGroup(`Grupo ${data.groups.length + 1}`);
    setData((d) => ({ groups: [...d.groups, g], activeId: g.id }));
    setRenaming(g.id);
  };
  const selectGroup = (id: string) => setData((d) => ({ ...d, activeId: id }));
  const renameGroup = (id: string, name: string) =>
    setData((d) => ({
      ...d,
      groups: d.groups.map((g) => (g.id === id ? { ...g, name } : g)),
    }));
  const deleteGroup = (id: string) =>
    setData((d) => {
      if (d.groups.length === 1) {
        const cleared = { ...d.groups[0], topics: [] };
        return { groups: [cleared], activeId: cleared.id };
      }
      const groups = d.groups.filter((g) => g.id !== id);
      const activeId = d.activeId === id ? groups[0].id : d.activeId;
      return { groups, activeId };
    });

  // ---- topic / task ops ----------------------------------------------------
  const patchActive = (fn: (g: typeof active) => typeof active) =>
    setData((d) => ({
      ...d,
      groups: d.groups.map((g) => (g.id === active.id ? fn(g) : g)),
    }));

  const addTopic = () =>
    patchActive((g) => ({ ...g, topics: [...g.topics, newTopic()] }));

  const renameTopic = (topicId: string, title: string) =>
    patchActive((g) => ({
      ...g,
      topics: g.topics.map((t) => (t.id === topicId ? { ...t, title } : t)),
    }));

  const deleteTopic = (topicId: string) =>
    patchActive((g) => ({
      ...g,
      topics: g.topics.filter((t) => t.id !== topicId),
    }));

  const addTask = (topicId: string) =>
    patchActive((g) => ({
      ...g,
      topics: g.topics.map((t) =>
        t.id === topicId ? { ...t, tasks: [...t.tasks, newTask("")] } : t
      ),
    }));

  const patchTask = (topicId: string, taskId: string, patch: Partial<Task>) =>
    patchActive((g) => ({
      ...g,
      topics: g.topics.map((t) =>
        t.id === topicId
          ? {
              ...t,
              tasks: t.tasks.map((tk) =>
                tk.id === taskId ? { ...tk, ...patch } : tk
              ),
            }
          : t
      ),
    }));

  const deleteTask = (topicId: string, taskId: string) =>
    patchActive((g) => ({
      ...g,
      topics: g.topics.map((t) =>
        t.id === topicId
          ? { ...t, tasks: t.tasks.filter((tk) => tk.id !== taskId) }
          : t
      ),
    }));

  const cyclePriority = (topicId: string, task: Task) => {
    const i = PRIORITY_CYCLE.indexOf(task.priority);
    const next = PRIORITY_CYCLE[(i + 1) % PRIORITY_CYCLE.length];
    patchTask(topicId, task.id, { priority: next });
  };

  // ---- AI ------------------------------------------------------------------
  const mergeTopics = (incoming: Topic[]) =>
    patchActive((g) => {
      const topics = g.topics.map((t) => ({ ...t }));
      for (const inc of incoming) {
        const existing = topics.find(
          (t) => t.title.trim().toLowerCase() === inc.title.trim().toLowerCase()
        );
        if (existing) existing.tasks = [...existing.tasks, ...inc.tasks];
        else topics.push(inc);
      }
      return { ...g, topics };
    });

  const organize = async () => {
    const text = input.trim();
    if (!text) return;
    setError(null);
    setAi("organizing");
    try {
      const topics = await organizeIntoTopics(text);
      if (topics.length === 0) {
        setError("A IA não encontrou tarefas no texto.");
      } else {
        mergeTopics(topics);
        setInput("");
      }
    } catch (e) {
      setError(typeof e === "string" ? e : "Falha ao organizar com a IA.");
    } finally {
      setAi("idle");
    }
  };

  const toggleMic = async () => {
    if (ai === "organizing" || ai === "transcribing") return;
    if (ai === "idle") {
      try {
        const rec = new Recorder();
        await rec.start();
        recorderRef.current = rec;
        setAi("recording");
      } catch {
        setError("Não consegui acessar o microfone.");
      }
      return;
    }
    // recording -> stop & transcribe into the input box
    setAi("transcribing");
    try {
      const rec = recorderRef.current;
      const { base64, filename } = await rec!.stop();
      const text = await transcribeAudio(base64, filename);
      setInput((prev) => (prev ? prev + " " : "") + text.trim());
    } catch (e) {
      setError(typeof e === "string" ? e : "Falha ao transcrever.");
    } finally {
      recorderRef.current = null;
      setAi("idle");
    }
  };

  const busy = ai === "organizing" || ai === "transcribing";

  return (
    <aside className="notes">
      <header className="notes__head">
        <span className="notes__title">📋 Roadmap</span>
        <button className="notes__close" onClick={onClose} title="Fechar">
          ✕
        </button>
      </header>

      <div className="notes__tabs">
        {data.groups.map((g) => (
          <div
            key={g.id}
            className={`note-tab ${g.id === active.id ? "note-tab--active" : ""}`}
            onClick={() => selectGroup(g.id)}
            onDoubleClick={() => setRenaming(g.id)}
            title="Clique para abrir · 2 cliques para renomear"
          >
            {renaming === g.id ? (
              <input
                autoFocus
                className="note-tab__input"
                value={g.name}
                onChange={(e) => renameGroup(g.id, e.target.value)}
                onBlur={() => setRenaming(null)}
                onKeyDown={(e) => e.key === "Enter" && setRenaming(null)}
              />
            ) : (
              <span className="note-tab__name">{g.name}</span>
            )}
            {data.groups.length > 1 && (
              <button
                className="note-tab__x"
                title="Excluir grupo"
                onClick={(e) => {
                  e.stopPropagation();
                  deleteGroup(g.id);
                }}
              >
                ✕
              </button>
            )}
          </div>
        ))}
        <button className="notes__add" onClick={addGroup} title="Novo grupo">
          +
        </button>
      </div>

      <div className="roadmap">
        {active.topics.length === 0 ? (
          <div className="roadmap__empty">
            <p>Sem tarefas ainda.</p>
            <p className="roadmap__empty-hint">
              Fale 🎙 ou escreva embaixo um monte de ideias e clique em
              <b> Organizar com IA</b> — ela cria os tópicos e tarefas pra você.
            </p>
          </div>
        ) : (
          active.topics.map((topic) => (
            <TopicCard
              key={topic.id}
              topic={topic}
              onRename={(title) => renameTopic(topic.id, title)}
              onDelete={() => deleteTopic(topic.id)}
              onAddTask={() => addTask(topic.id)}
              onTaskText={(taskId, text) => patchTask(topic.id, taskId, { text })}
              onToggle={(taskId, done) => patchTask(topic.id, taskId, { done })}
              onCycle={(task) => cyclePriority(topic.id, task)}
              onDeleteTask={(taskId) => deleteTask(topic.id, taskId)}
            />
          ))
        )}
        <button className="roadmap__add-topic" onClick={addTopic}>
          + Tópico manual
        </button>
      </div>

      {error && <div className="roadmap__error">{error}</div>}

      <div className="ai-bar">
        <textarea
          className="ai-bar__input"
          value={input}
          disabled={busy}
          placeholder="Fale ou escreva tudo que precisa fazer…"
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              organize();
            }
          }}
        />
        <div className="ai-bar__actions">
          <button
            className={`ai-mic ${ai === "recording" ? "ai-mic--rec" : ""}`}
            onClick={toggleMic}
            disabled={ai === "organizing" || ai === "transcribing"}
            title="Falar"
          >
            {ai === "recording"
              ? "● Parar"
              : ai === "transcribing"
              ? "…"
              : "🎙"}
          </button>
          <button
            className="ai-organize"
            onClick={organize}
            disabled={busy || !input.trim()}
            title="Organizar com IA (⌘Enter)"
          >
            {ai === "organizing" ? "Organizando…" : "✨ Organizar com IA"}
          </button>
        </div>
      </div>
    </aside>
  );
}

function TopicCard({
  topic,
  onRename,
  onDelete,
  onAddTask,
  onTaskText,
  onToggle,
  onCycle,
  onDeleteTask,
}: {
  topic: Topic;
  onRename: (title: string) => void;
  onDelete: () => void;
  onAddTask: () => void;
  onTaskText: (taskId: string, text: string) => void;
  onToggle: (taskId: string, done: boolean) => void;
  onCycle: (task: Task) => void;
  onDeleteTask: (taskId: string) => void;
}) {
  const doneCount = topic.tasks.filter((t) => t.done).length;
  return (
    <div className="topic">
      <div className="topic__head">
        <input
          className="topic__title"
          value={topic.title}
          onChange={(e) => onRename(e.target.value)}
        />
        <span className="topic__count">
          {doneCount}/{topic.tasks.length}
        </span>
        <button className="topic__del" onClick={onDelete} title="Excluir tópico">
          ✕
        </button>
      </div>
      <div className="topic__tasks">
        {topic.tasks.map((task) => (
          <div key={task.id} className={`task ${task.done ? "task--done" : ""}`}>
            <button
              className={`task__check ${task.done ? "task__check--on" : ""}`}
              onClick={() => onToggle(task.id, !task.done)}
            >
              {task.done ? "✓" : ""}
            </button>
            <input
              className="task__text"
              value={task.text}
              placeholder="Nova tarefa…"
              onChange={(e) => onTaskText(task.id, e.target.value)}
            />
            <button
              className={`prio prio--${task.priority}`}
              onClick={() => onCycle(task)}
              title="Clique para mudar a prioridade"
            >
              {PRIORITY_LABEL[task.priority]}
            </button>
            <button
              className="task__del"
              onClick={() => onDeleteTask(task.id)}
              title="Excluir"
            >
              ✕
            </button>
          </div>
        ))}
        <button className="topic__add-task" onClick={onAddTask}>
          + tarefa
        </button>
      </div>
    </div>
  );
}
