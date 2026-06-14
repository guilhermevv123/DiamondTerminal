import { PaneNode } from "../types";

const KEY = "diamond-terminal.session.v1";

/** Persists the current pane layout so it can be reopened later. */
export function saveSession(tree: PaneNode) {
  try {
    localStorage.setItem(KEY, JSON.stringify(tree));
  } catch {
    /* storage full or unavailable */
  }
}

/** Returns the last saved pane layout, or null if there is none. */
export function loadSession(): PaneNode | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as PaneNode) : null;
  } catch {
    return null;
  }
}
