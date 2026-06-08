import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { WebglAddon } from "@xterm/addon-webgl";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

interface Session {
  term: Terminal;
  fit: FitAddon;
}

interface PtyOutput {
  id: string;
  data: string;
}

interface AttachOptions {
  cwd?: string;
  command?: string;
}

const THEME = {
  background: "#0c1424",
  foreground: "#e8eef6",
  cursor: "#56b6f5",
  cursorAccent: "#0c1424",
  selectionBackground: "#56b6f555",
  black: "#3b475c",
  red: "#ff7b72",
  green: "#3fb950",
  yellow: "#e3b341",
  blue: "#56b6f5",
  magenta: "#a78bfa",
  cyan: "#39d4cf",
  white: "#b1bac4",
  brightBlack: "#5a6b80",
  brightRed: "#ffa198",
  brightGreen: "#56d364",
  brightYellow: "#f2cc60",
  brightBlue: "#79c0ff",
  brightMagenta: "#c8a8ff",
  brightCyan: "#56d4dd",
  brightWhite: "#f0f6fc",
};

const FONT_KEY = "diamond-terminal.fontSize";
const MIN_FONT = 8;
const MAX_FONT = 24;

class TerminalManager {
  private sessions = new Map<string, Session>();
  private created = new Set<string>();
  private listening = false;
  private fontSize = Number(localStorage.getItem(FONT_KEY)) || 12;

  private async ensureListeners() {
    if (this.listening) return;
    this.listening = true;
    await listen<PtyOutput>("pty://output", (event) => {
      const session = this.sessions.get(event.payload.id);
      session?.term.write(event.payload.data);
    });
    await listen<{ id: string }>("pty://exit", (event) => {
      const session = this.sessions.get(event.payload.id);
      session?.term.write("\r\n\x1b[2m[processo encerrado]\x1b[0m\r\n");
    });
  }

  /** Attaches the terminal `id` into `container`, creating it on first use. */
  async attach(id: string, container: HTMLElement, opts: AttachOptions = {}) {
    const existing = this.sessions.get(id);
    if (existing) {
      if (
        existing.term.element &&
        existing.term.element.parentElement !== container
      ) {
        container.appendChild(existing.term.element);
      }
      this.fit(id);
      return;
    }

    const term = new Terminal({
      fontFamily:
        'Menlo, "SF Mono", "JetBrains Mono", "Fira Code", monospace',
      fontSize: this.fontSize,
      lineHeight: 1.15,
      cursorBlink: true,
      cursorStyle: "bar",
      allowProposedApi: true,
      scrollback: 10000,
      theme: THEME,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.loadAddon(new WebLinksAddon());
    term.open(container);

    // GPU rendering keeps many busy terminals smooth; fall back silently if the
    // WebGL context is lost or unavailable.
    try {
      const webgl = new WebglAddon();
      webgl.onContextLoss(() => webgl.dispose());
      term.loadAddon(webgl);
    } catch {
      /* WebGL unavailable: xterm uses its DOM renderer */
    }

    fit.fit();

    term.onData((data) => {
      invoke("write_terminal", { id, data }).catch(() => {});
    });

    // Register synchronously so a concurrent attach re-parents this instance.
    this.sessions.set(id, { term, fit });

    await this.ensureListeners();
    if (!this.created.has(id)) {
      this.created.add(id);
      await invoke("create_terminal", {
        id,
        cols: term.cols,
        rows: term.rows,
        cwd: opts.cwd && opts.cwd.trim() ? opts.cwd : null,
        command: opts.command && opts.command.trim() ? opts.command : null,
      }).catch((e) => console.error("create_terminal", e));
    }
  }

  fit(id: string) {
    const session = this.sessions.get(id);
    if (!session) return;
    try {
      session.fit.fit();
      invoke("resize_terminal", {
        id,
        cols: session.term.cols,
        rows: session.term.rows,
      }).catch(() => {});
    } catch {
      /* container not measurable yet */
    }
  }

  focus(id: string) {
    this.sessions.get(id)?.term.focus();
  }

  /** Writes text into a terminal (used to inject transcribed speech). */
  insertText(id: string, text: string) {
    if (!text) return;
    invoke("write_terminal", { id, data: text }).catch(() => {});
  }

  // ---- Font zoom (Cmd +/-) -------------------------------------------------
  getFontSize() {
    return this.fontSize;
  }

  changeFontSize(delta: number) {
    this.setFontSize(this.fontSize + delta);
  }

  setFontSize(size: number) {
    this.fontSize = Math.min(MAX_FONT, Math.max(MIN_FONT, size));
    localStorage.setItem(FONT_KEY, String(this.fontSize));
    this.sessions.forEach(({ term }, id) => {
      term.options.fontSize = this.fontSize;
      this.fit(id);
    });
  }

  async dispose(id: string) {
    const session = this.sessions.get(id);
    if (!session) return;
    this.sessions.delete(id);
    this.created.delete(id);
    await invoke("close_terminal", { id }).catch(() => {});
    session.term.dispose();
  }

  /** Sends recorded audio to OpenAI and returns the transcript. */
  async transcribe(
    apiKey: string,
    model: string,
    audioBase64: string,
    filename: string,
    language: string
  ): Promise<string> {
    return invoke<string>("transcribe_audio", {
      apiKey,
      model,
      audioBase64,
      filename,
      language: language || null,
    });
  }
}

export const terminals = new TerminalManager();
