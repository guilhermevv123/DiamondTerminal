import { useEffect, useRef, useState } from "react";
import { terminals } from "../lib/terminalManager";

interface Props {
  id: string;
  index: number;
  focused: boolean;
  cwd: string;
  command: string;
  onFocus: () => void;
  onSplitRow: () => void;
  onSplitCol: () => void;
  onClose: () => void;
  onSwap: (sourceId: string, targetId: string) => void;
}

export default function TerminalPane({
  id,
  index,
  focused,
  cwd,
  command,
  onFocus,
  onSplitRow,
  onSplitCol,
  onClose,
  onSwap,
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    terminals.attach(id, host, { cwd, command });

    // Coalesce resize bursts into one fit per animation frame.
    let raf = 0;
    const ro = new ResizeObserver(() => {
      if (raf) cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => terminals.fit(id));
    });
    ro.observe(host);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
    };
    // cwd/command only matter on first creation, so we intentionally key on id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (focused) terminals.focus(id);
  }, [focused, id]);

  return (
    <div
      className={`pane ${focused ? "pane--focused" : ""} ${
        dragOver ? "pane--dragover" : ""
      }`}
      data-term-id={id}
      onMouseDownCapture={onFocus}
      onFocusCapture={onFocus}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const src = e.dataTransfer.getData("text/pane");
        if (src && src !== id) onSwap(src, id);
      }}
    >
      <div
        className="pane__bar"
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData("text/pane", id);
          e.dataTransfer.effectAllowed = "move";
        }}
        title="Arraste para trocar de posição"
      >
        <span className="pane__tag">{index + 1}</span>
        <span className="pane__title">terminal</span>
        <div className="pane__actions">
          <button
            title="Dividir ao lado (vertical)"
            onClick={(e) => {
              e.stopPropagation();
              onSplitRow();
            }}
          >
            ▥
          </button>
          <button
            title="Dividir abaixo (horizontal)"
            onClick={(e) => {
              e.stopPropagation();
              onSplitCol();
            }}
          >
            ▤
          </button>
          <button
            className="pane__close"
            title="Fechar terminal"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
          >
            ✕
          </button>
        </div>
      </div>
      <div className="pane__term" ref={hostRef} />
    </div>
  );
}
