import type { Editor } from "./document.ts";
import type { Diagram, Place } from "./diagrams.ts";
import { type Motion, nearest, type Target } from "./spatial.ts";

export interface Press {
  edit?: string;
  caret?: "start" | "end";
}

const PLACES: Record<string, Place> = {
  "+": "alone",
  o: "child",
  A: "child",
  O: "sibling",
  I: "before",
};

const isMotion = (key: string): key is Motion => ["h", "j", "k", "l"].includes(key);

function step(diagram: Diagram, targets: Target[], from: string | undefined, key: string) {
  if (!from) return diagram.root;
  if (isMotion(key)) return nearest(targets, from, key);
  const link = diagram.links.find((l) => l.id === from);
  if (link) return key === "w" ? link.target : link.source;
  const index = diagram.nodes.findIndex((n) => n.id === from);
  return diagram.nodes[index + (key === "w" ? 1 : -1)]?.id;
}

function advance(path: string[], next: string, visual: boolean) {
  const index = path.indexOf(next);
  if (!visual) path.length = 0;
  else if (index >= 0) path.length = index;
  path.push(next);
}

export function createKeymap(editor: Editor, locate: () => Target[]) {
  let visual = false;
  let waitingForG = false;

  function reset() {
    visual = false;
    waitingForG = false;
  }

  editor.on("change", reset);

  function press(key: string): Press | null {
    const { diagram } = editor;
    if (!diagram) return null;
    const isNode = (id: string) => diagram.nodes.some((n) => n.id === id);
    const path = [...editor.selection];
    const selected = path.at(-1);
    const node = selected && isNode(selected) ? selected : undefined;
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
      if (selected) editor.setSelection([selected], "canvas");
      return {};
    }
    if (key === "v" || key === "*") {
      if (key === "*") reset();
      const ids = key === "*" ? [...diagram.nodes, ...diagram.links].map((item) => item.id) : path;
      if (!ids.length && diagram.root) ids.push(diagram.root);
      visual = ids.length > 0;
      editor.setSelection(ids, "canvas");
      return {};
    }
    if (visual && key === "o") {
      editor.setSelection(path.reverse(), "canvas");
      return {};
    }

    if (key === "g" && !secondG) {
      waitingForG = true;
      return {};
    }
    if (secondG && key !== "g") return {};
    if (key === "g" || key === "G" || isMotion(key) || key === "w" || key === "b") {
      let next: string | undefined;
      if (key === "g") next = diagram.nodes[0]?.id;
      else if (key === "G") next = diagram.nodes.at(-1)?.id;
      else next = step(diagram, isMotion(key) ? locate() : [], selected, key);
      if (next) advance(path, next, visual);
      editor.setSelection(path, "canvas");
      return {};
    }

    if ((key === "x" || key === "d") && selected) {
      const back = diagram.back(selected);
      reset();
      editor.deleteEntities(path, "canvas");
      editor.setSelection(back && !path.includes(back) ? [back] : [], "canvas");
      return {};
    }
    if (key === "c") {
      const source = path.find(isNode);
      if (source && node && source !== node) {
        editor.dispatch(diagram.connect(source, node));
        reset();
        editor.setSelection([node], "canvas");
      } else if (node) visual = true;
      return {};
    }
    if (visual || path.length > 1) return null;

    const place = PLACES[key];
    if (place) return { edit: editor.add(place, selected) };

    if (!selected || (!node && !diagram.links.some((l) => l.id === selected))) return null;
    if (key === "i") return { edit: selected, caret: "start" };
    if (key === "a") return { edit: selected, caret: "end" };

    return null;
  }

  return {
    press,
    reset,
    jump(id: string, from: readonly string[] = editor.selection) {
      waitingForG = false;
      const path = [...from];
      advance(path, id, visual);
      editor.setSelection(path, "canvas");
    },
    get visual() {
      return visual;
    },
  };
}
