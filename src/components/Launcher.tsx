import { useState } from "react";

interface Props {
  onStart: (count: number) => void;
  onOpenSettings: () => void;
  onRestore: () => void;
  hasSession: boolean;
  folder: string;
}

const OPTIONS = [1, 2, 3, 4, 6, 9];

export default function Launcher({
  onStart,
  onOpenSettings,
  onRestore,
  hasSession,
  folder,
}: Props) {
  const [count, setCount] = useState(2);

  return (
    <div className="launcher" data-tauri-drag-region>
      <button className="launcher__gear" onClick={onOpenSettings} title="Configurações">
        ⚙
      </button>

      <div className="launcher__card">
        <div className="launcher__logo">
          <span className="launcher__diamond">◆</span>
        </div>
        <h1 className="launcher__title">Diamond Terminal</h1>
        <p className="launcher__subtitle">Quantos terminais você quer abrir?</p>

        <div className="launcher__grid">
          {OPTIONS.map((n) => (
            <button
              key={n}
              className={`count-btn ${count === n ? "count-btn--active" : ""}`}
              onClick={() => setCount(n)}
            >
              <span className="count-btn__num">{n}</span>
              <Preview n={n} />
            </button>
          ))}
        </div>

        <div className="launcher__custom">
          <label>Outro número</label>
          <input
            type="number"
            min={1}
            max={16}
            value={count}
            onChange={(e) =>
              setCount(Math.min(16, Math.max(1, Number(e.target.value) || 1)))
            }
          />
        </div>

        <button className="launcher__start" onClick={() => onStart(count)}>
          Abrir {count} {count === 1 ? "terminal" : "terminais"} →
        </button>

        {hasSession && (
          <button className="launcher__restore" onClick={onRestore}>
            ↻ Restaurar última sessão
          </button>
        )}

        <button className="launcher__settings-link" onClick={onOpenSettings}>
          {folder
            ? `Pasta: ${shorten(folder)}`
            : "Definir pasta padrão e comandos iniciais"}
        </button>
      </div>
    </div>
  );
}

function shorten(path: string): string {
  const parts = path.split("/").filter(Boolean);
  return parts.length <= 2 ? path : `…/${parts.slice(-2).join("/")}`;
}

/** Tiny live mosaic preview of how the panes will be arranged. */
function Preview({ n }: { n: number }) {
  return (
    <span className={`preview preview--${Math.min(n, 9)}`}>
      {Array.from({ length: Math.min(n, 9) }).map((_, i) => (
        <i key={i} />
      ))}
    </span>
  );
}
