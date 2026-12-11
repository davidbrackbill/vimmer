import { describe, expect, test } from "bun:test";
import { MermaidWysiwygEditor } from "@visimer/core";
import { diagramOf, renamed } from "../src/diagrams.ts";
import { Editor } from "../src/document.ts";
import { createKeymap } from "../src/keys.ts";
import { PRESETS } from "../src/samples.ts";
import { actionKeys } from "../src/menu.ts";
import { matches, panToward } from "../src/search.ts";
import type { Target } from "../src/spatial.ts";

const TREE = "flowchart TD\n  A --> B\n  A --> C\n  B --> D";

const DRAWN: Target[] = [
  { id: "node:A", x: 100, y: 0 },
  { id: "edge:A->B#0", x: 60, y: 50 },
  { id: "edge:A->C#0", x: 140, y: 50 },
  { id: "node:B", x: 40, y: 100 },
  { id: "node:C", x: 160, y: 100 },
  { id: "edge:B->D#0", x: 40, y: 150 },
  { id: "node:D", x: 40, y: 200 },
];

function setup(code: string, selected?: string) {
  const editor = new Editor({ code });
  if (selected) editor.setSelection([selected]);
  const keys = createKeymap(editor, () => DRAWN);
  return { editor, keys, press: keys.press };
}

const edges = (editor: MermaidWysiwygEditor) =>
  editor.result.flowchart!.edges.map((e) => `${e.source}>${e.target}`);

describe("motions", () => {
  test.each([
    ["node:A", "j", "edge:A->B#0"],
    ["edge:A->B#0", "j", "node:B"],
    ["edge:A->B#0", "l", "edge:A->C#0"],
    ["node:C", "h", "node:B"],
    ["node:D", "k", "edge:B->D#0"],
    ["node:A", "k", "node:A"],
  ])("from %s, %s lands on %s", (from, key, to) => {
    const { editor, press } = setup(TREE, from);
    press(key);
    expect(editor.selection).toEqual([to]);
  });

  test("a motion with nothing selected picks the root", () => {
    const { editor, press } = setup("flowchart TD\n  B --> C\n  A --> B");
    press("j");
    expect(editor.selection).toEqual(["node:A"]);
  });

  test("a diagram that is all cycle takes its first node as the root", () => {
    const { editor } = setup("flowchart TD\n  A --> B --> A");
    expect(diagramOf(editor.result)!.root).toBe("node:A");
  });
});

describe("adding nodes", () => {
  test("A appends a child to the selected node", () => {
    const { editor, press } = setup(TREE, "node:D");
    expect(press("A")).toEqual({ edit: "node:E" });
    expect(edges(editor)).toContain("D>E");
  });

  test("I inserts a node between the selected one and its parents", () => {
    const code = "flowchart TD\n  A -.->|yes| B --> C\n  D --> B";
    const { editor, press } = setup(code, "node:B");
    expect(press("I")).toEqual({ edit: "node:E" });
    expect(edges(editor).sort()).toEqual(["A>E", "B>C", "D>E", "E>B"]);
    expect(editor.code).toContain("A -.->|yes| E");
    press("u");
    expect(editor.code).toBe(code);
  });

  test("I on a root puts a new node ahead of it", () => {
    const { editor, press } = setup(TREE, "node:A");
    press("I");
    expect(edges(editor)).toContain("E>A");
    expect(edges(editor)).toHaveLength(4);
  });

  test("o adds a connected child as one undo step", () => {
    const { editor, press } = setup(TREE, "node:B");
    expect(press("o")).toEqual({ edit: "node:E" });
    expect(editor.selection).toEqual(["node:E"]);
    expect(edges(editor)).toContain("B>E");
    press("u");
    expect(editor.code).toBe(TREE);
    expect(editor.selection).toEqual(["node:B"]);
    press("ctrl+r");
    expect(edges(editor)).toContain("B>E");
  });

  test.each(["node:B", "edge:A->B#0", undefined])("n adds an unconnected node from %s", (from) => {
    const { editor, press } = setup(TREE, from);
    expect(press("n")).toEqual({ edit: "node:E" });
    expect(editor.selection).toEqual(["node:E"]);
    expect(edges(editor)).toEqual(["A>B", "A>C", "B>D"]);
  });

  test("O adds a sibling under the same parent", () => {
    const { editor, press } = setup(TREE, "node:B");
    press("O");
    expect(edges(editor)).toContain("A>E");
  });

  test("o on an empty diagram adds the first node", () => {
    const { editor, press } = setup("flowchart TD");
    expect(press("o")?.edit).toBeDefined();
    expect(editor.result.flowchart!.nodes).toHaveLength(1);
  });
});

describe("editing", () => {
  test("i and a edit the selected node or link from either end", () => {
    expect(setup(TREE, "node:D").press("i")).toEqual({ edit: "node:D", caret: "start" });
    expect(setup(TREE, "edge:B->D#0").press("a")).toEqual({ edit: "edge:B->D#0", caret: "end" });
  });

  test("c marks a source and Enter on a target connects it", () => {
    const { editor, keys, press } = setup(TREE, "node:C");
    press("c");
    expect(keys.source).toBe("node:C");
    editor.setSelection(["node:D"]);
    press("Enter");
    expect(edges(editor)).toContain("C>D");
    expect(keys.source).toBeUndefined();
  });

  test("Escape drops the mark and keeps the selection", () => {
    const { editor, keys, press } = setup(TREE, "node:C");
    press("c");
    press("Escape");
    press("Escape");
    expect(keys.source).toBeUndefined();
    expect(editor.selection).toEqual(["node:C"]);
  });

  test("d removes a node and selects its parent", () => {
    const { editor, press } = setup(TREE, "node:B");
    press("d");
    expect(editor.result.flowchart!.nodeById.has("B")).toBeFalse();
    expect(editor.result.flowchart!.nodeById.has("D")).toBeTrue();
    expect(editor.selection).toEqual(["node:A"]);
  });

  test.each(["", "\n"])("d removes a freshly appended node, ending %j", (end) => {
    const code = `flowchart TD\n  A --> B\n  C[New]\n  B --> C${end}`;
    const { editor, press } = setup(code, "node:C");
    press("d");
    expect(editor.code).toBe(`flowchart TD\n  A --> B${end}`);
    expect(editor.selection).toEqual(["node:B"]);
    press("u");
    expect(editor.code).toBe(code);
  });

  test("unsupported diagram types are left alone", () => {
    expect(setup('pie\n  "a" : 1').press("o")).toBeNull();
  });
});

describe.each([
  ["state", PRESETS.state, "state:Editing", "state:Previewing"],
  ["class", PRESETS.class, "class:Editor", "class:Diagram"],
  ["er", PRESETS.er, "entity:DOC", "entity:EDGE"],
  ["sequence", PRESETS.sequence, "participant:H", "participant:D"],
])("%s diagrams", (_, code, root, other) => {
  const diagram = (editor: MermaidWysiwygEditor) => diagramOf(editor.result)!;

  test("the root is found and a motion with nothing selected picks it", () => {
    const { editor, press } = setup(code);
    press("j");
    expect(editor.selection).toEqual([root]);
  });

  test("n adds a node as one undo step", () => {
    const { editor, press } = setup(code, root);
    const count = diagram(editor).nodes.length;
    const added = press("n")!.edit!;
    expect(diagram(editor).nodes).toHaveLength(count + 1);
    expect(editor.selection).toEqual([added]);
    press("u");
    expect(editor.code).toBe(code);
  });

  test("c then Enter connects two nodes", () => {
    const { editor, press } = setup(code, root);
    press("c");
    editor.setSelection([other]);
    press("Enter");
    expect(diagram(editor).links).toContainEqual(
      expect.objectContaining({ source: root, target: other }),
    );
  });

  test("d removes the selected node", () => {
    const { editor, press } = setup(code, other);
    press("d");
    expect(diagram(editor).nodes.map((n) => n.id)).not.toContain(other);
  });
});

describe.each([
  ["state", PRESETS.state, "state:Previewing"],
  ["class", PRESETS.class, "class:Diagram"],
  ["er", PRESETS.er, "entity:NODE"],
])("%s links", (_, code, node) => {
  const ends = (editor: MermaidWysiwygEditor) => diagramOf(editor.result)!.links;

  test("o adds a connected child", () => {
    const { editor, press } = setup(code, node);
    const target = press("o")!.edit!;
    expect(ends(editor)).toContainEqual(expect.objectContaining({ source: node, target }));
  });

  test("I moves incoming links to a new node ahead of this one", () => {
    const { editor, press } = setup(code, node);
    const incoming = ends(editor).filter((l) => l.target === node).length;
    const added = press("I")!.edit!;
    expect(ends(editor).filter((l) => l.target === added)).toHaveLength(incoming);
    expect(ends(editor).filter((l) => l.target === node)).toEqual([
      expect.objectContaining({ source: added }),
    ]);
  });
});

describe("sequence messages", () => {
  const messages = (editor: MermaidWysiwygEditor) =>
    diagramOf(editor.result)!.links.map((l) => `${l.source.slice(12)}>${l.target.slice(12)}`);

  test.each([
    ["o", ["H>E", "E>D", "D>E", "D>E", "E>H"]],
    ["O", ["H>E", "E>D", "E>D", "D>E", "E>H"]],
  ])("%s on a message adds one beside it and selects it", (key, expected) => {
    const { editor, press } = setup(PRESETS.sequence, "event:5");
    const added = press(key)!.edit!;
    expect(messages(editor)).toEqual(expected);
    expect(editor.selection).toEqual([added]);
    expect(editor.code.split("\n")[Number(added.slice(6))]).toContain(": message");
  });

  test("o on a participant sends a message to its neighbor", () => {
    const { editor, press } = setup(PRESETS.sequence, "participant:D");
    press("o");
    expect(messages(editor).at(-1)).toBe("D>E");
  });

  test("d on a message selects the one before it", () => {
    const { editor, press } = setup(PRESETS.sequence, "event:5");
    press("d");
    expect(editor.selection).toEqual(["event:4"]);
  });
});

describe("gantt tasks", () => {
  const names = (editor: MermaidWysiwygEditor) =>
    diagramOf(editor.result)!.nodes.map((n) => n.name);

  test.each([
    ["o", 1],
    ["O", 0],
  ])("%s adds a task beside the selected one", (key, index) => {
    const { editor, press } = setup(PRESETS.gantt, "task:4");
    const added = press(key)!.edit!;
    expect(names(editor).indexOf("New task")).toBe(index);
    expect(editor.selection).toEqual([added]);
  });

  test("d selects the task before, and c does nothing", () => {
    const { editor, press } = setup(PRESETS.gantt, "task:5");
    expect(press("c")).toBeNull();
    press("d");
    expect(editor.selection).toEqual(["task:4"]);
  });
});

describe("renaming", () => {
  test("a node whose id changes with its name is still found", () => {
    const editor = new Editor({ code: PRESETS.class });
    const before = diagramOf(editor.result);
    editor.dispatch({ type: "cl.renameClass", id: "Editor", name: "Pane" });
    expect(renamed(before, diagramOf(editor.result), "class:Editor")).toBe("class:Pane");
  });
});

describe("popover letters", () => {
  test("node and link actions get their own letters", () => {
    expect(actionKeys(["Node shape", "Colors", "Duplicate", "Edit text", "Delete"])).toEqual([
      "s",
      "c",
      "d",
      "e",
      "x",
    ]);
    const link = actionKeys([
      "Arrow",
      "Stroke",
      "Edge color",
      "Animate edge",
      "Edge curve (diagram-wide)",
      "Reverse direction",
      "Edit text",
      "Delete",
    ]);
    expect(link).toEqual(["a", "s", "c", "m", "u", "r", "e", "x"]);
  });

  test("other actions take unused letters", () => {
    expect(actionKeys(["Something", "Delete", "Another"])).toEqual(["a", "x", "b"]);
  });
});

describe("search", () => {
  const graph = diagramOf(
    new Editor({ code: "flowchart TD\n  A[Start] -->|yes| B[Stop]\n  B --> C[Restart]" }).result,
  )!;

  test.each([
    ["STAR", ["node:A", "node:C", "edge:A->B#0", "edge:B->C#0"]],
    ["yes", ["edge:A->B#0"]],
    ["stop -> rest", ["edge:B->C#0"]],
    ["b → c", ["edge:B->C#0"]],
    ["nothing", []],
    ["  ", []],
  ])("%j finds %j", (query, found) => {
    expect(matches(graph, query)).toEqual(found);
  });

  const box = { x: 100, y: 0, width: 400, height: 300 };

  test("a match in view leaves the diagram where it is", () => {
    expect(panToward({ x: 200, y: 100 }, box)).toBeNull();
  });

  test("a match out of view is brought to the center", () => {
    expect(panToward({ x: 900, y: 100 }, box)).toEqual({ dx: -600, dy: 50 });
  });
});
