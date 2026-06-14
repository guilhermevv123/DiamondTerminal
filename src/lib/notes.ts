export type Priority = "alta" | "media" | "baixa" | "normal";

export interface Task {
  id: string;
  text: string;
  priority: Priority;
  done: boolean;
}

export interface Topic {
  id: string;
  title: string;
  tasks: Task[];
}

export interface NoteGroup {
  id: string;
  name: string;
  topics: Topic[];
}

export interface NotesData {
  groups: NoteGroup[];
  activeId: string | null;
}

const KEY = "diamond-terminal.notes.v1";

export function uid(prefix = "n"): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export function newTask(text: string, priority: Priority = "normal"): Task {
  return { id: uid("t"), text, priority, done: false };
}

export function newTopic(title = "Novo tópico"): Topic {
  return { id: uid("tp"), title, tasks: [] };
}

export function newGroup(name = "Novo grupo"): NoteGroup {
  return { id: uid("g"), name, topics: [] };
}

/** Loads notes, migrating any old free-text groups into a roadmap shape. */
export function loadNotes(): NotesData {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as any;
      if (parsed.groups?.length) {
        const groups: NoteGroup[] = parsed.groups.map((g: any) => {
          if (Array.isArray(g.topics)) return g as NoteGroup;
          // Migrate old { content } groups: turn non-empty lines into tasks.
          const lines: string[] = (g.content ?? "")
            .split("\n")
            .map((l: string) => l.trim())
            .filter(Boolean);
          const topic = newTopic("Notas");
          topic.tasks = lines.map((l) => newTask(l));
          return { id: g.id ?? uid("g"), name: g.name ?? "Grupo", topics: lines.length ? [topic] : [] };
        });
        return { groups, activeId: parsed.activeId ?? groups[0].id };
      }
    }
  } catch {
    /* fall through */
  }
  const first = newGroup("Geral");
  return { groups: [first], activeId: first.id };
}

export function saveNotes(data: NotesData) {
  localStorage.setItem(KEY, JSON.stringify(data));
}
