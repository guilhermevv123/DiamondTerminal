import { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { Settings } from "../lib/settings";

interface Props {
  initial: Settings;
  onSave: (s: Settings) => void;
  onClose: () => void;
}

const MODELS = [
  { id: "gpt-4o-mini-transcribe", label: "gpt-4o-mini-transcribe (mais barato)" },
  { id: "whisper-1", label: "whisper-1" },
  { id: "gpt-4o-transcribe", label: "gpt-4o-transcribe (mais preciso)" },
];

export default function SettingsModal({ initial, onSave, onClose }: Props) {
  const [folder, setFolder] = useState(initial.folder);
  const [command, setCommand] = useState(initial.command);
  const [commandsText, setCommandsText] = useState(initial.commands.join("\n"));
  const [openaiKey, setOpenaiKey] = useState(initial.openaiKey);
  const [openaiModel, setOpenaiModel] = useState(initial.openaiModel);
  const [language, setLanguage] = useState(initial.language);
  const [showKey, setShowKey] = useState(false);

  const pickFolder = async () => {
    const selected = await open({ directory: true, multiple: false });
    if (typeof selected === "string") setFolder(selected);
  };

  const save = () => {
    onSave({
      folder: folder.trim(),
      command: command.trim(),
      commands: commandsText.split("\n").map((c) => c.trimEnd()),
      openaiKey: openaiKey.trim(),
      openaiModel,
      language: language.trim(),
    });
  };

  return (
    <div className="modal-overlay" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
        <header className="modal__head">
          <h2>Configurações</h2>
          <button className="modal__x" onClick={onClose}>
            ✕
          </button>
        </header>

        <div className="modal__body">
          <section className="field">
            <label>Pasta padrão dos terminais</label>
            <p className="field__hint">
              Onde os terminais abrem (ex.: seu vault do Obsidian). Vazio = pasta
              pessoal.
            </p>
            <div className="field__row">
              <input
                value={folder}
                placeholder="/Users/voce/Obsidian/MeuVault"
                onChange={(e) => setFolder(e.target.value)}
              />
              <button className="btn btn--soft" onClick={pickFolder}>
                Procurar…
              </button>
            </div>
          </section>

          <section className="field">
            <label>Comando inicial (roda em TODOS os terminais)</label>
            <p className="field__hint">
              Roda automaticamente em cada terminal ao abrir. Ex.:{" "}
              <code>claude</code>. Deixe vazio para abrir só o shell.
            </p>
            <input
              value={command}
              placeholder="claude"
              onChange={(e) => setCommand(e.target.value)}
            />
          </section>

          <section className="field">
            <label>Comandos por terminal (opcional, avançado)</label>
            <p className="field__hint">
              Uma linha por terminal, na ordem. Quem tiver linha aqui ignora o
              comando acima. Ex.: linha 1 → <code>claude</code>, linha 2 →{" "}
              <code>codex</code>.
            </p>
            <textarea
              rows={4}
              value={commandsText}
              placeholder={"claude\ncodex"}
              onChange={(e) => setCommandsText(e.target.value)}
            />
          </section>

          <div className="modal__divider">Transcrição de voz (OpenAI)</div>

          <section className="field">
            <label>Chave da API OpenAI (opcional)</label>
            <p className="field__hint">
              Já vem uma chave embutida — só preencha se quiser usar a sua.
              Guardada só no seu Mac.
            </p>
            <div className="field__row">
              <input
                type={showKey ? "text" : "password"}
                value={openaiKey}
                placeholder="sk-..."
                onChange={(e) => setOpenaiKey(e.target.value)}
              />
              <button
                className="btn btn--soft"
                onClick={() => setShowKey((v) => !v)}
              >
                {showKey ? "Ocultar" : "Ver"}
              </button>
            </div>
          </section>

          <section className="field field--grid">
            <div>
              <label>Modelo</label>
              <select
                value={openaiModel}
                onChange={(e) => setOpenaiModel(e.target.value)}
              >
                {MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label>Idioma</label>
              <input
                value={language}
                placeholder="pt"
                onChange={(e) => setLanguage(e.target.value)}
              />
            </div>
          </section>
        </div>

        <footer className="modal__foot">
          <button className="btn btn--ghost" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn btn--primary" onClick={save}>
            Salvar
          </button>
        </footer>
      </div>
    </div>
  );
}
