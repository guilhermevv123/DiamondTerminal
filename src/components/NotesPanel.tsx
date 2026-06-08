import { useEffect, useRef, useState } from "react";
import {
  loadNotes,
  newGroup,
  NotesData,
  saveNotes,
} from "../lib/notes";

interface Props {
  onClose: () => void;
}

export default function NotesPanel({ onClose }: Props) {
  const [data, setData] = useState<NotesData>(() => loadNotes());
  const [renaming, setRenaming] = useState<string | null>(null);
  const saveTimer = useRef<number | null>(null);

  // Debounced persistence so typing stays smooth.
  useEffect(() => {
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => saveNotes(data), 250);
    return () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
    };
  }, [data]);

  const active = data.groups.find((g) => g.id === data.activeId) ?? data.groups[0];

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
        // Never leave zero groups; just clear the last one.
        return { groups: [{ ...d.groups[0], content: "" }], activeId: d.groups[0].id };
      }
      const groups = d.groups.filter((g) => g.id !== id);
      const activeId = d.activeId === id ? groups[0].id : d.activeId;
      return { groups, activeId };
    });

  const updateContent = (content: string) =>
    setData((d) => ({
      ...d,
      groups: d.groups.map((g) =>
        g.id === active.id ? { ...g, content } : g
      ),
    }));

  return (
    <aside className="notes">
      <header className="notes__head">
        <span className="notes__title">📝 Notas</span>
        <button className="notes__close" onClick={onClose} title="Fechar notas">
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
                onKeyDown={(e) => {
                  if (e.key === "Enter") setRenaming(null);
                }}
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

      <textarea
        className="notes__editor"
        placeholder="Escreva suas anotações aqui…"
        value={active.content}
        onChange={(e) => updateContent(e.target.value)}
      />

      <footer className="notes__foot">
        {active.content.length} caracteres · salvo automaticamente
      </footer>
    </aside>
  );
}
