export interface Settings {
  /** Folder the terminals open in (e.g. your Obsidian vault). Empty = home. */
  folder: string;
  /** Command run in EVERY terminal on launch (e.g. "claude"). */
  command: string;
  /**
   * Optional per-terminal overrides, one command per line. If a terminal has a
   * matching line, it runs instead of the global command. Empty lines fall back
   * to the global command.
   */
  commands: string[];
  /** OpenAI API key, stored locally only (optional; a default is built in). */
  openaiKey: string;
  /** Transcription model (cheapest by default). */
  openaiModel: string;
  /** Optional language hint for transcription, e.g. "pt". */
  language: string;
}

const KEY = "diamond-terminal.settings.v1";

export const DEFAULT_SETTINGS: Settings = {
  folder: "",
  command: "",
  commands: [],
  openaiKey: "",
  openaiModel: "gpt-4o-mini-transcribe",
  language: "pt",
};

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: Settings) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

/**
 * Returns the startup command for the terminal at `index`.
 *
 * Rules (designed to be foolproof):
 * - If there are 2+ per-terminal lines, map each line to its terminal in order
 *   (advanced mode); terminals without a line fall back to the global command.
 * - Otherwise a SINGLE command — typed in either field — runs in EVERY terminal.
 */
export function commandForIndex(s: Settings, index: number): string {
  const lines = s.commands.map((c) => c.trim());
  const nonEmpty = lines.filter(Boolean);
  const global = s.command.trim();

  if (nonEmpty.length >= 2) {
    return lines[index] || global;
  }
  return global || nonEmpty[0] || "";
}
