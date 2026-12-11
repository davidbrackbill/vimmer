import { MermaidWysiwygEditor } from "@visimer/core";
import { diagramOf, type Place } from "./diagrams.ts";
import { type Motion, nearest, type Target } from "./spatial.ts";

export interface Press {
  edit?: string;
  caret?: "start" | "end";
}

const PLACES: Record<string, Place> = {
  n: "alone",
  o: "child",
  A: "child",
  O: "sibling",
  I: "before",
};

const isMotion = (key: string): key is Motion => ["h", "j", "k", "l"].includes(key);

export function createKeymap(editor: MermaidWysiwygEditor, locate: () => Target[]) {
  let source: string | undefined;

  function add(place: Place, selected: string | undefined): Press {
    const scratch = new MermaidWysiwygEditor({ code: editor.code });
    const created = diagramOf(scratch.result)!.add(scratch, place, selected);
    if (!created) return {};
    editor.setCode(scratch.code, "canvas");
    editor.setSelection([created], "canvas");
    return { edit: created };
  }

  function press(key: string): Press | null {
    const diagram = diagramOf(editor.result);
    if (!diagram) return null;
    const isNode = (id: string) => diagram.nodes.some((n) => n.id === id);
    if (source && !isNode(source)) source = undefined;

    if (key === "u" || key === "ctrl+r") {
      if (key === "u") editor.undo();
      else editor.redo();
      return {};
    }
    if (key === "Escape") {
      source = undefined;
      return {};
    }

    const [selected, ...others] = editor.selection;
    if (others.length) return null;
    const node = selected && isNode(selected) ? selected : undefined;

    if (isMotion(key)) {
      const next = selected ? nearest(locate(), selected, key) : diagram.root;
      if (next) editor.setSelection([next], "canvas");
      return {};
    }

    if (key === "Enter") {
      if (source && node) {
        if (node !== source) editor.dispatch(diagram.connect!(source, node));
        source = undefined;
        editor.setSelection([node], "canvas");
      }
      return {};
    }

    const place = PLACES[key];
    if (place) return add(place, selected);

    if (!selected || (!node && !diagram.links.some((l) => l.id === selected))) return null;
    if (key === "i") return { edit: selected, caret: "start" };
    if (key === "a") return { edit: selected, caret: "end" };

    if (key === "d") {
      const back = diagram.back(selected);
      editor.deleteEntities([selected], "canvas");
      if (back) editor.setSelection([back], "canvas");
      return {};
    }

    if (key === "c" && node && diagram.connect) {
      source = node;
      return {};
    }
    return null;
  }

  return {
    press,
    get source() {
      return source;
    },
  };
}
