import { useRef } from "react";
import { PaneNode } from "../types";
import TerminalPane from "./TerminalPane";

interface Props {
  node: PaneNode;
  path: string; // path of splits from the root, e.g. "a/b"
  focusedId: string | null;
  cwd: string;
  indexOf: (id: string) => number;
  commandFor: (index: number) => string;
  onFocus: (id: string) => void;
  onSplit: (id: string, dir: "row" | "col") => void;
  onClose: (id: string) => void;
  onRatio: (path: string, ratio: number) => void;
  onSwap: (sourceId: string, targetId: string) => void;
}

export default function SplitView(props: Props) {
  const { node, path } = props;
  const containerRef = useRef<HTMLDivElement>(null);

  if (node.type === "leaf") {
    const index = props.indexOf(node.id);
    return (
      <TerminalPane
        id={node.id}
        index={index}
        focused={props.focusedId === node.id}
        cwd={props.cwd}
        command={props.commandFor(index)}
        onFocus={() => props.onFocus(node.id)}
        onSplitRow={() => props.onSplit(node.id, "row")}
        onSplitCol={() => props.onSplit(node.id, "col")}
        onClose={() => props.onClose(node.id)}
        onSwap={props.onSwap}
      />
    );
  }

  const isRow = node.dir === "row";

  const startDrag = (e: React.MouseEvent) => {
    e.preventDefault();
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();

    const onMove = (ev: MouseEvent) => {
      const ratio = isRow
        ? (ev.clientX - rect.left) / rect.width
        : (ev.clientY - rect.top) / rect.height;
      props.onRatio(path, ratio);
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      document.body.style.cursor = "";
    };
    document.body.style.cursor = isRow ? "col-resize" : "row-resize";
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const aFlex = node.ratio;
  const bFlex = 1 - node.ratio;

  return (
    <div ref={containerRef} className={`split split--${node.dir}`}>
      <div className="split__child" style={{ flexGrow: aFlex }}>
        <SplitView
          {...props}
          node={node.a}
          path={path === "" ? "a" : `${path}/a`}
        />
      </div>
      <div className={`divider divider--${node.dir}`} onMouseDown={startDrag} />
      <div className="split__child" style={{ flexGrow: bFlex }}>
        <SplitView
          {...props}
          node={node.b}
          path={path === "" ? "b" : `${path}/b`}
        />
      </div>
    </div>
  );
}
