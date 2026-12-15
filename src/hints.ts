import type { PopoverAction } from "@visimer/dom";
import type { Editor } from "./document.ts";

type Group = Record<string, string | false | undefined>;

type Section = NonNullable<NonNullable<PopoverAction["panel"]>["sections"]>[number];
export type Choice = PopoverAction & Partial<Section["items"][number]>;

export interface Menu {
  title: string;
  keys: string[];
  sections: (Omit<Section, "items"> & { items: Choice[] })[];
}

export interface Hints extends Partial<Menu> {
  title: string;
  groups: Group[];
  palette?: Menu;
  choosing?: boolean;
}

export const TYPING: Hints = {
  title: "Label",
  groups: [{ "Enter Esc": "save", "⇧Enter": "new line" }],
};

export const SEARCHING: Hints = {
  title: "Search",
  groups: [{ "↓ ↑": "next, previous match", Enter: "go to match", Esc: "cancel" }],
};

export function hintsFor(
  { diagram, selection: path, canUndo, canRedo }: Editor,
  visual: boolean,
  waitingForG: boolean,
  searched: boolean,
): Hints {
  const selected = path.at(-1) ?? "";
  if (!diagram) return { title: "Limited support", groups: [] };
  if (waitingForG) return { title: "g", groups: [{ g: "first", Esc: "cancel" }] };

  const { nodeById, linkById } = diagram;
  const node = nodeById.has(selected);
  const link = linkById.has(selected);
  const move: Group = {
    "h j k l": "move",
    "w b": link && "to its end, start",
    "/": "search",
    "n N": searched && "next, previous match",
  };
  if (visual || path.length > 1) {
    const connects = node && path.find((id) => nodeById.has(id)) !== selected;
    return {
      title: `${path.length} selected`,
      groups: [
        move,
        { c: connects && "connect first to last", "d x": "delete selection" },
        {
          o: visual && path.length > 1 && "switch active end",
          "*": "select everything",
          Esc: "keep only the last",
        },
      ],
    };
  }

  const flow = diagram.kind === "flowchart";
  const add: Group = flow
    ? {
        "o A": node && "add a child",
        O: node && diagram.back(selected) && "add a sibling",
        I: node && "insert a node before",
        "+": "add node",
      }
    : {
        "o A": link && "reply",
        "O I": link && "add a message before",
        "o A O": node && "send a message",
        "+": "add participant",
      };
  const edit: Group = {
    "i a": (node || link) && "edit label",
    ...add,
    c: node && (flow ? "connect nodes" : "connect participants"),
    "d x": selected && "delete",
  };
  const title = node ? (flow ? "Node" : "Participant") : link ? (flow ? "Link" : "Message") : "";
  return {
    title: title || "Nothing selected",
    groups: [
      move,
      edit,
      { v: "select along a path", "*": "select everything" },
      { u: canUndo && "undo", "^r": canRedo && "redo" },
    ],
  };
}
