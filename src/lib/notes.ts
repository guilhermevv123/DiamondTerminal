export interface NoteGroup {
  id: string;
  name: string;
  content: string;
}

export interface NotesData {
  groups: NoteGroup[];
  activeId: string | null;
}

const KEY = "diamond-terminal.notes.v1";

function uid(): string {
  return `note-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export function newGroup(name = "Novo grupo"): NoteGroup {
  return { id: uid(), name, content: "" };
}

export function loadNotes(): NotesData {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as NotesData;
      if (parsed.groups?.length) return parsed;
    }
  } catch {
    /* fall through to default */
  }
  const first = newGroup("Geral");
  return { groups: [first], activeId: first.id };
}

export function saveNotes(data: NotesData) {
  localStorage.setItem(KEY, JSON.stringify(data));
}
