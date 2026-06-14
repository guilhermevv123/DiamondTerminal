import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Launcher from "./components/Launcher";
import SplitView from "./components/SplitView";
import SettingsModal from "./components/SettingsModal";
import NotesPanel from "./components/NotesPanel";
import ComposeBar from "./components/ComposeBar";
import { PaneNode } from "./types";
import {
  buildLayout,
  closeLeaf,
  collectIds,
  setRatio,
  splitLeaf,
  swapLeaves,
} from "./lib/paneTree";
import { terminals } from "./lib/terminalManager";
import {
  commandForIndex,
  loadSettings,
  saveSettings,
  Settings,
} from "./lib/settings";
import { Recorder } from "./lib/recorder";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { quotePath, clipboardImageToPath } from "./lib/images";
import { loadSession, saveSession } from "./lib/session";

type View = "launcher" | "workspace";
type MicState = "idle" | "recording" | "transcribing";

export default function App() {
  const [view, setView] = useState<View>("launcher");
  const [tree, setTree] = useState<PaneNode | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mic, setMic] = useState<MicState>("idle");
  const [notesOpen, setNotesOpen] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const recorderRef = useRef<Recorder | null>(null);
  const focusedIdRef = useRef<string | null>(null);
  focusedIdRef.current = focusedId;

  const ids = useMemo(() => (tree ? collectIds(tree) : []), [tree]);
  const indexOf = useCallback((id: string) => ids.indexOf(id), [ids]);
  const commandFor = useCallback(
    (index: number) => commandForIndex(settings, index),
    [settings]
  );

  const flash = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 4000);
  };

  const start = (count: number) => {
    const next = buildLayout(count);
    setTree(next);
    setFocusedId(collectIds(next)[0] ?? null);
    setView("workspace");
  };

  // Persist the current layout so it can be restored after closing the app.
  useEffect(() => {
    if (tree) saveSession(tree);
  }, [tree]);

  // Reopen the last saved layout (recreates the same panes + startup commands).
  const restoreSession = () => {
    const saved = loadSession();
    if (!saved) return;
    setTree(saved);
    setFocusedId(collectIds(saved)[0] ?? null);
    setView("workspace");
  };

  // Send composed/dictated text to the focused terminal without stealing focus.
  const sendCompose = (text: string): boolean => {
    const id = focusedIdRef.current;
    if (!id) {
      flash("Clique em um terminal primeiro.");
      return false;
    }
    terminals.insertText(id, text + "\r");
    return true;
  };

  const handleSplit = useCallback((id: string, dir: "row" | "col") => {
    setTree((prev) => {
      if (!prev) return prev;
      const { tree: next, newId } = splitLeaf(prev, id, dir);
      if (newId) setFocusedId(newId);
      return next;
    });
  }, []);

  const handleClose = useCallback((id: string) => {
    terminals.dispose(id);
    setTree((prev) => {
      if (!prev) return prev;
      const next = closeLeaf(prev, id);
      if (next === null) {
        setView("launcher");
        setFocusedId(null);
        return null;
      }
      setFocusedId(collectIds(next)[0] ?? null);
      return next;
    });
  }, []);

  const handleRatio = useCallback((path: string, ratio: number) => {
    setTree((prev) => (prev ? setRatio(prev, path, ratio) : prev));
  }, []);

  const handleSwap = useCallback((sourceId: string, targetId: string) => {
    setTree((prev) => (prev ? swapLeaves(prev, sourceId, targetId) : prev));
  }, []);

  const newSession = () => {
    ids.forEach((id) => terminals.dispose(id));
    setTree(null);
    setFocusedId(null);
    setView("launcher");
  };

  const onSaveSettings = (s: Settings) => {
    setSettings(s);
    saveSettings(s);
    setSettingsOpen(false);
  };

  // Paste an image from the clipboard into the focused terminal (as a file path).
  const pasteImage = useCallback(async (silent: boolean) => {
    const id = focusedIdRef.current;
    if (!id) {
      if (!silent) flash("Clique em um terminal primeiro.");
      return;
    }
    try {
      const path = await clipboardImageToPath();
      terminals.insertText(id, quotePath(path));
      terminals.focus(id);
      flash("Imagem colada ✓");
    } catch {
      if (!silent) flash("Nenhuma imagem na área de transferência.");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- Voice transcription -------------------------------------------------
  const toggleMic = async () => {
    if (mic === "transcribing") return;

    if (mic === "idle") {
      try {
        const rec = new Recorder();
        await rec.start();
        recorderRef.current = rec;
        setMic("recording");
      } catch {
        flash("Não consegui acessar o microfone. Verifique a permissão.");
      }
      return;
    }

    // Currently recording -> stop and transcribe.
    setMic("transcribing");
    try {
      const rec = recorderRef.current;
      if (!rec) {
        setMic("idle");
        return;
      }
      const { base64, filename } = await rec.stop();
      const text = await terminals.transcribe(
        settings.openaiKey,
        settings.openaiModel,
        base64,
        filename,
        settings.language
      );
      const clean = text.trim();
      if (clean && focusedId) {
        terminals.insertText(focusedId, clean);
        terminals.focus(focusedId);
      } else if (!clean) {
        flash("Nada foi reconhecido no áudio.");
      }
    } catch (e) {
      flash(typeof e === "string" ? e : "Falha ao transcrever.");
    } finally {
      recorderRef.current = null;
      setMic("idle");
    }
  };

  // ---- Keyboard shortcuts --------------------------------------------------
  useEffect(() => {
    if (view !== "workspace") return;
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;

      // Font zoom
      if (e.key === "=" || e.key === "+") {
        e.preventDefault();
        terminals.changeFontSize(1);
        return;
      }
      if (e.key === "-") {
        e.preventDefault();
        terminals.changeFontSize(-1);
        return;
      }
      if (e.key === "0") {
        e.preventDefault();
        terminals.setFontSize(12);
        return;
      }

      if (!focusedId) return;
      if (e.key === "d") {
        e.preventDefault();
        handleSplit(focusedId, e.shiftKey ? "col" : "row");
      } else if (e.key === "w") {
        e.preventDefault();
        handleClose(focusedId);
      } else if (e.key === "v" && !e.shiftKey) {
        // Try pasting a clipboard image; stay silent so normal text paste
        // (handled by the terminal) isn't interrupted by a toast.
        pasteImage(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view, focusedId, handleSplit, handleClose, pasteImage]);

  // ---- Image drop from Finder ---------------------------------------------
  useEffect(() => {
    let unlisten: (() => void) | undefined;

    getCurrentWebview()
      .onDragDropEvent((event) => {
        if (event.payload.type !== "drop") return;
        const paths = event.payload.paths;
        if (!paths || paths.length === 0) return;
        const { x, y } = event.payload.position;
        const id = paneIdAtPhysical(x, y) ?? focusedIdRef.current;
        if (!id) return;
        // Insert each dropped file's real path (agents read images by path).
        terminals.insertText(id, paths.map(quotePath).join(""));
        terminals.focus(id);
      })
      .then((u) => {
        unlisten = u;
      });

    return () => {
      unlisten?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const settingsModal = settingsOpen ? (
    <SettingsModal
      initial={settings}
      onSave={onSaveSettings}
      onClose={() => setSettingsOpen(false)}
    />
  ) : null;

  if (view === "launcher" || !tree) {
    return (
      <>
        <Launcher
          onStart={start}
          onOpenSettings={() => setSettingsOpen(true)}
          onRestore={restoreSession}
          hasSession={!!loadSession()}
          folder={settings.folder}
        />
        {settingsModal}
        {toast && <div className="toast">{toast}</div>}
      </>
    );
  }

  return (
    <div className="workspace">
      <header className="topbar" data-tauri-drag-region>
        <div className="topbar__brand">
          <span className="topbar__diamond">◆</span>
          Diamond Terminal
        </div>
        <div className="topbar__actions">
          <span className="topbar__count">
            {ids.length} {ids.length === 1 ? "terminal" : "terminais"}
          </span>

          <button
            className={`mic-btn ${mic !== "idle" ? `mic-btn--${mic}` : ""}`}
            title="Falar e transcrever para o terminal em foco"
            onClick={toggleMic}
          >
            {mic === "recording" ? "● Gravando" : mic === "transcribing" ? "… Transcrevendo" : "🎙 Falar"}
          </button>

          <button
            className="topbar__btn"
            title="Dividir painel ao lado (⌘D)"
            onClick={() => focusedId && handleSplit(focusedId, "row")}
          >
            ▥ Lado
          </button>
          <button
            className="topbar__btn"
            title="Dividir painel abaixo (⌘⇧D)"
            onClick={() => focusedId && handleSplit(focusedId, "col")}
          >
            ▤ Abaixo
          </button>
          <button
            className={`topbar__btn ${composeOpen ? "topbar__btn--on" : ""}`}
            title="Barra para ditar/escrever e enviar ao terminal"
            onClick={() => setComposeOpen((v) => !v)}
          >
            ✏️ Ditar
          </button>
          <button
            className="topbar__btn"
            title="Colar imagem da área de transferência (⌘V)"
            onClick={() => pasteImage(false)}
          >
            📷 Imagem
          </button>
          <button
            className={`topbar__btn ${notesOpen ? "topbar__btn--on" : ""}`}
            title="Bloco de notas por grupos"
            onClick={() => setNotesOpen((v) => !v)}
          >
            📝 Notas
          </button>
          <button
            className="topbar__btn"
            title="Configurações"
            onClick={() => setSettingsOpen(true)}
          >
            ⚙
          </button>
          <button className="topbar__btn topbar__btn--ghost" onClick={newSession}>
            Nova sessão
          </button>
        </div>
      </header>

      <div className="workspace__main">
        <div className="workspace__body">
          <SplitView
            node={tree}
            path=""
            focusedId={focusedId}
            cwd={settings.folder}
            indexOf={indexOf}
            commandFor={commandFor}
            onFocus={setFocusedId}
            onSplit={handleSplit}
            onClose={handleClose}
            onRatio={handleRatio}
            onSwap={handleSwap}
          />
        </div>
        {notesOpen && <NotesPanel onClose={() => setNotesOpen(false)} />}
      </div>

      {composeOpen && (
        <ComposeBar
          targetLabel={
            focusedId ? `terminal ${indexOf(focusedId) + 1}` : null
          }
          onSend={sendCompose}
          onClose={() => setComposeOpen(false)}
        />
      )}

      {settingsModal}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

/** Returns the terminal id of the pane under the given CSS coordinates. */
function paneIdAt(x: number, y: number): string | null {
  const el = document.elementFromPoint(x, y) as HTMLElement | null;
  const pane = el?.closest(".pane") as HTMLElement | null;
  return pane?.getAttribute("data-term-id") ?? null;
}

/**
 * Tauri reports drop coordinates in physical pixels, but elementFromPoint wants
 * CSS pixels. On Retina the two differ by devicePixelRatio. We try the CSS
 * conversion first and fall back to the raw value so the right pane is found
 * regardless of how the platform reports the position.
 */
function paneIdAtPhysical(x: number, y: number): string | null {
  const dpr = window.devicePixelRatio || 1;
  const candidates: Array<[number, number]> = [
    [x / dpr, y / dpr],
    [x, y],
  ];
  for (const [cx, cy] of candidates) {
    if (cx <= window.innerWidth && cy <= window.innerHeight) {
      const id = paneIdAt(cx, cy);
      if (id) return id;
    }
  }
  return null;
}
