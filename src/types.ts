// A leaf holds a single live terminal, identified by its id.
export interface Leaf {
  type: "leaf";
  id: string;
}

// A split divides space between two children, either side-by-side ("row",
// a vertical divider) or stacked ("col", a horizontal divider).
export interface Split {
  type: "split";
  dir: "row" | "col";
  a: PaneNode;
  b: PaneNode;
  ratio: number; // fraction of space given to child "a" (0..1)
}

export type PaneNode = Leaf | Split;
