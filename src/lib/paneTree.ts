import { Leaf, PaneNode, Split } from "../types";

let counter = 0;

/** Unique terminal id generator. */
export function newId(): string {
  counter += 1;
  return `term-${Date.now().toString(36)}-${counter}`;
}

export function leaf(id?: string): Leaf {
  return { type: "leaf", id: id ?? newId() };
}

/** Combines nodes into a balanced binary line with equal-sized segments. */
function evenLine(nodes: PaneNode[], dir: "row" | "col"): PaneNode {
  if (nodes.length === 1) return nodes[0];
  const mid = Math.floor(nodes.length / 2);
  const left = nodes.slice(0, mid);
  const right = nodes.slice(mid);
  const split: Split = {
    type: "split",
    dir,
    a: evenLine(left, dir),
    b: evenLine(right, dir),
    ratio: mid / nodes.length,
  };
  return split;
}

/**
 * Builds a clean grid for `n` terminals. Rows are stacked vertically and each
 * row is filled left-to-right, e.g. 6 -> two rows of three (3x2), 9 -> 3x3.
 */
export function buildLayout(n: number): PaneNode {
  if (n <= 1) return leaf();
  const rows = Math.max(1, Math.round(Math.sqrt(n)));
  const base = Math.floor(n / rows);
  const extra = n % rows;

  const rowNodes: PaneNode[] = [];
  for (let r = 0; r < rows; r++) {
    const cols = base + (r < extra ? 1 : 0);
    const cells: PaneNode[] = [];
    for (let c = 0; c < cols; c++) cells.push(leaf());
    rowNodes.push(evenLine(cells, "row"));
  }
  return evenLine(rowNodes, "col");
}

/** Collects every terminal id present in the tree, in visual order. */
export function collectIds(node: PaneNode, acc: string[] = []): string[] {
  if (node.type === "leaf") {
    acc.push(node.id);
  } else {
    collectIds(node.a, acc);
    collectIds(node.b, acc);
  }
  return acc;
}

/** Replaces the leaf `targetId` with a split containing it plus a new leaf. */
export function splitLeaf(
  node: PaneNode,
  targetId: string,
  dir: "row" | "col"
): { tree: PaneNode; newId: string } {
  let createdId = "";
  function walk(n: PaneNode): PaneNode {
    if (n.type === "leaf") {
      if (n.id === targetId) {
        const fresh = leaf();
        createdId = fresh.id;
        const split: Split = { type: "split", dir, a: n, b: fresh, ratio: 0.5 };
        return split;
      }
      return n;
    }
    return { ...n, a: walk(n.a), b: walk(n.b) };
  }
  const tree = walk(node);
  return { tree, newId: createdId };
}

/**
 * Removes the leaf `targetId`. Its sibling takes over the parent's space.
 * Returns null if the removed leaf was the only pane left.
 */
export function closeLeaf(node: PaneNode, targetId: string): PaneNode | null {
  if (node.type === "leaf") {
    return node.id === targetId ? null : node;
  }
  if (node.a.type === "leaf" && node.a.id === targetId) return node.b;
  if (node.b.type === "leaf" && node.b.id === targetId) return node.a;

  const a = closeLeaf(node.a, targetId);
  const b = closeLeaf(node.b, targetId);
  if (a === null) return b;
  if (b === null) return a;
  return { ...node, a, b };
}

/** Swaps the positions of two terminals by exchanging their leaf ids. */
export function swapLeaves(node: PaneNode, idA: string, idB: string): PaneNode {
  if (node.type === "leaf") {
    if (node.id === idA) return { ...node, id: idB };
    if (node.id === idB) return { ...node, id: idA };
    return node;
  }
  return { ...node, a: swapLeaves(node.a, idA, idB), b: swapLeaves(node.b, idA, idB) };
}

/** Updates the ratio of the split addressed by the given path. */
export function setRatio(node: PaneNode, path: string, ratio: number): PaneNode {
  if (node.type === "leaf") return node;
  if (path === "") {
    return { ...node, ratio: Math.min(0.85, Math.max(0.15, ratio)) };
  }
  const [head, ...rest] = path.split("/");
  const restPath = rest.join("/");
  if (head === "a") return { ...node, a: setRatio(node.a, restPath, ratio) };
  return { ...node, b: setRatio(node.b, restPath, ratio) };
}
