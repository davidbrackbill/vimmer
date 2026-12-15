import type { Editor } from "./document.ts";
import type { Diagram, Place } from "./diagrams.ts";
import { hintsFor } from "./hints.ts";
import { type Motion, nearest, type Target } from "./spatial.ts";

export interface Press {
  edit?: string;
  caret?: "start" | "end";
  zoom?: "in" | "out" | "fit";
}

const PLACES: Record<string, Place> = {
  o: "child",
  O: "alone",
  A: "child",
  s: "sibling",
  I: "before",
};

const isMotion = (key: string): key is Motion => ["h", "j", "k", "l"].includes(key);

function step(diagram: Diagram, locate: () => Target[], from: string | undefined, key: string) {
  if (key === "g") return diagram.nodes[0]?.id;
  if (key === "G") return diagram.nodes.at(-1)?.id;
  if (!from) return diagram.root;
  if (isMotion(key)) return nearest(locate(), from, key);
  const node = diagram.nodeById.get(from);
  if (node) return diagram.nodes[node.index + (key === "w" ? 1 : -1)]?.id;
  const link = diagram.linkById.get(from);
  if (link) return key === "w" ? link.target : link.source;
  return key === "w" ? diagram.nodes[0]?.id : undefined;
}

export function createKeymap(editor: Editor, locate: () => Target[]) {
  let visual = false;
  let waitingForG = false;

  function reset() {
    visual = false;
    waitingForG = false;
  }

  editor.on("change", reset);

  function select(ids: string[]): Press {
    editor.setSelection(ids, "canvas");
    return {};
  }

  function jump(id: string, from: readonly string[] = editor.selection) {
    waitingForG = false;
    if (!visual) return select([id]);
    const index = from.indexOf(id);
    return select(index < 0 ? [...from, id] : from.slice(0, index + 1));
  }

  function press(key: string): Press | null {
    const { diagram } = editor;
    if (!diagram) return null;
    const path = editor.selection;
    const selected = path.at(-1);
    const secondG = waitingForG;
    waitingForG = false;

    if (key === "u" || key === "ctrl+r") {
      reset();
      if (key === "u") editor.undo();
      else editor.redo();
      return {};
    }
    if (key === "Escape" || (visual && key === "v")) {
      reset();
      return select(selected ? [selected] : []);
    }
    if (key === "v" || key === "*") {
      const ids =
        key === "*" ? [...diagram.nodes, ...diagram.links].map((item) => item.id) : [...path];
      if (!ids.length && diagram.root) ids.push(diagram.root);
      visual = ids.length > 0;
      return select(ids);
    }
    if (visual && key === "o") return select(path.toReversed());

    if (key === "g" && !secondG) {
      waitingForG = true;
      return {};
    }
    if (secondG && key !== "g") return {};
    if (key === "z") return { zoom: "fit" };
    if (key === "+" || key === "-") return { zoom: key === "+" ? "in" : "out" };
    if (isMotion(key) || ["g", "G", "w", "b"].includes(key)) {
      const next = step(diagram, locate, selected, key);
      return next ? jump(next) : {};
    }

    if ((key === "x" || key === "d") && selected) {
      const back = diagram.back(selected);
      reset();
      editor.deleteEntities(path, "canvas");
      return select(back && !path.includes(back) ? [back] : []);
    }
    if (key === "c") {
      if (!selected || !diagram.nodeById.has(selected)) return {};
      const source = path.find((id) => diagram.nodeById.has(id));
      if (source && source !== selected) {
        editor.dispatch(diagram.connect(source, selected));
        reset();
        return select([selected]);
      }
      visual = true;
      return {};
    }
    if (visual || path.length > 1) return null;

    const place = PLACES[key];
    if (place) return { edit: editor.add(place, selected) };

    if (!selected || (key !== "i" && key !== "a")) return null;
    if (!diagram.nodeById.has(selected) && !diagram.linkById.has(selected)) return null;
    return { edit: selected, caret: key === "i" ? "start" : "end" };
  }

  return {
    press,
    reset,
    jump,
    hints: (searched = false) => hintsFor(editor, visual, waitingForG, searched),
    get visual() {
      return visual;
    },
  };
}
