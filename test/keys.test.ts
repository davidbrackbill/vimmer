import { describe, expect, test } from "bun:test";
import { MermaidWysiwygEditor } from "@visimer/core";
import { diagramOf, renamed } from "../src/diagrams.ts";
import { Editor } from "../src/document.ts";
import { createKeymap } from "../src/keys.ts";
import { PRESETS } from "../src/samples.ts";
import { actionKeys, arrange, createActions } from "../src/actions.ts";
import { matches, panToward, repeatIndex } from "../src/search.ts";
import { nearest, type Target } from "../src/spatial.ts";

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
  test("aligned targets outrank closer wide targets and ties keep drawing order", () => {
    const targets = [
      { id: "start", x: 0, y: 0 },
      { id: "near", x: 4, y: 0 },
      { id: "wide", x: 5, y: 11 },
      { id: "first", x: 10, y: 20 },
      { id: "second", x: 50, y: 0 },
    ];
    expect(nearest(targets, "start", "l")).toBe("first");
    expect(nearest(targets.slice(0, 3), "start", "l")).toBe("wide");
  });

  test("navigation reuses the diagram until the document changes", () => {
    const { editor, press } = setup(TREE, "node:A");
    const original = editor.diagram;
    press("w");
    expect(editor.diagram).toBe(original);
    press("d");
    expect(editor.diagram?.nodes.map((n) => n.name)).toEqual(["A", "C", "D"]);
    press("u");
    expect(editor.diagram?.nodes).toEqual(original?.nodes);
  });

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

describe("zooming", () => {
  test("- and + zoom and z fits, leaving the diagram alone", () => {
    const { editor, press } = setup(TREE, "node:B");
    expect([..."-+z"].map(press)).toEqual([{ zoom: "out" }, { zoom: "in" }, { zoom: "fit" }]);
    expect(editor.code).toBe(TREE);
    expect(editor.selection).toEqual(["node:B"]);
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

  test.each(["node:B", "edge:A->B#0", undefined])("O adds an unconnected node from %s", (from) => {
    const { editor, press } = setup(TREE, from);
    expect(press("O")).toEqual({ edit: "node:E" });
    expect(editor.selection).toEqual(["node:E"]);
    expect(edges(editor)).toEqual(["A>B", "A>C", "B>D"]);
  });

  test("s adds a sibling under the same parent", () => {
    const { editor, press } = setup(TREE, "node:B");
    press("s");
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

  test("c connects two selected nodes immediately", () => {
    const { editor, press } = setup(TREE);
    editor.setSelection(["node:C", "node:D"]);
    press("c");
    expect(edges(editor)).toContain("C>D");
  });

  test("Escape cancels choosing a second node", () => {
    const { editor, keys, press } = setup(TREE, "node:C");
    press("c");
    expect(keys.visual).toBeTrue();
    press("Escape");
    expect(keys.visual).toBeFalse();
    expect(editor.selection).toEqual(["node:C"]);
    expect(editor.code).toBe(TREE);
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
    expect(setup("stateDiagram-v2\n  A --> B").press("o")).toBeNull();
  });
});

describe("sequence diagrams", () => {
  const diagram = (editor: MermaidWysiwygEditor) => diagramOf(editor.result)!;
  const code = PRESETS.sequence;

  test("the root is found and a motion with nothing selected picks it", () => {
    const { editor, press } = setup(code);
    press("j");
    expect(editor.selection).toEqual(["participant:H"]);
  });

  test("O adds a participant as one undo step", () => {
    const { editor, press } = setup(code, "participant:H");
    const count = diagram(editor).nodes.length;
    const added = press("O")!.edit!;
    expect(diagram(editor).nodes).toHaveLength(count + 1);
    expect(editor.selection).toEqual([added]);
    press("u");
    expect(editor.code).toBe(code);
  });

  test("c connects selected participants", () => {
    const { editor, press } = setup(code, "participant:H");
    editor.setSelection(["participant:H", "participant:D"]);
    press("c");
    expect(diagram(editor).links).toContainEqual(
      expect.objectContaining({ source: "participant:H", target: "participant:D" }),
    );
  });

  test("d removes the selected participant", () => {
    const { editor, press } = setup(code, "participant:D");
    press("d");
    expect(diagram(editor).nodes.map((n) => n.id)).not.toContain("participant:D");
  });
});

describe("participant types", () => {
  test.each([
    ["participant D as Diagram", 'participant D@{ "type" : "database" } as Diagram', "Diagram"],
    ["participant D", 'participant D@{ "type" : "database" }', "D"],
  ])("%s takes a type in the order Mermaid reads", (before, after, label) => {
    const code = `sequenceDiagram\n  ${before}\n  D->>D: hi`;
    const editor = new Editor({ code });
    editor.dispatch({ type: "seq.setParticipantType", id: "D", ptype: "database" }, "canvas");
    expect(editor.source).toBe(code.replace(before, after));
    const reopened = new Editor({ code: editor.source });
    expect(reopened.source).toBe(editor.source);
    expect(reopened.result.sequence!.participants).toEqual([
      expect.objectContaining({ id: "D", label, ptype: "database" }),
    ]);
    editor.undo();
    expect(editor.source).toBe(code);
  });
});

describe("sequence messages", () => {
  const messages = (editor: MermaidWysiwygEditor) =>
    diagramOf(editor.result)!.links.map((l) => `${l.source.slice(12)}>${l.target.slice(12)}`);

  test.each([
    ["o", ["H>E", "E>D", "D>E", "D>E", "E>H"]],
    ["A", ["H>E", "E>D", "D>E", "D>E", "E>H"]],
    ["I", ["H>E", "E>D", "E>D", "D>E", "E>H"]],
  ])("%s on a message adds one beside it and selects it", (key, expected) => {
    const { editor, press } = setup(PRESETS.sequence, "event:5");
    const added = press(key)!.edit!;
    expect(messages(editor)).toEqual(expected);
    expect(editor.selection).toEqual([added]);
    expect(editor.code.split("\n")[Number(added.slice(6))]).toContain(": message");
  });

  test("inserting before a message keeps it inside its fragment", () => {
    const code = "sequenceDiagram\n A->>B: one\n alt ok\n    B->>A: next\n end";
    const { editor, press } = setup(code, "event:3");
    expect(press("I")).toEqual({ edit: "event:3" });
    expect(editor.code).toBe(
      code.replace("    B->>A: next", "    B->>A: message\n    B->>A: next"),
    );
    press("u");
    expect(editor.code).toBe(code);
  });

  test("a lone participant can reply to a self-message", () => {
    const { editor, press } = setup("sequenceDiagram\n A->>A: first", "event:1");
    press("o");
    expect(messages(editor)).toEqual(["A>A", "A>A"]);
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

describe("renaming", () => {
  test("a participant whose id changes with its name is still found", () => {
    const editor = new Editor({ code: "sequenceDiagram\n  Human->>Editor: hi" });
    editor.setSelection(["participant:Editor"]);
    const before = editor.diagram;
    editor.dispatch({ type: "seq.renameParticipant", id: "Editor", name: "Pane" });
    const after = editor.diagram;
    expect(editor.selection).toEqual(["participant:Pane"]);
    expect(renamed(before, after, "participant:Editor")).toBe("participant:Pane");
  });
});

describe("actions", () => {
  test("node and link actions get their own letters", () => {
    expect(actionKeys(["Node shape", "Colors", "Duplicate", "Delete"])).toEqual([..."scdx"]);
    const link = actionKeys(["Line style", "Edge color", "Reverse direction", "Delete"]);
    expect(link).toEqual([..."scrx"]);
  });

  test("a link's line choices share one panel and label editing is left to i and a", () => {
    const choices = (title: string) => ({
      title,
      panel: { title, sections: [{ items: [{ title: `${title} 1`, onClick() {} }] }] },
    });
    const [style, ...rest] = arrange([
      choices("Arrow"),
      choices("Stroke"),
      choices("Edge color"),
      choices("Animate edge"),
      choices("Edge curve (diagram-wide)"),
      { title: "Edit text" },
      { title: "Delete" },
    ]);
    expect(style?.panel?.sections?.map((section) => section.title)).toEqual([
      "Stroke",
      "Arrow",
      "Edge curve (diagram-wide)",
      "Animate edge",
    ]);
    expect(rest.map((action) => action.title)).toEqual(["Edge color", "Delete"]);
  });

  test("a panel opens, steps back and runs the chosen item", () => {
    const ran: string[] = [];
    const item = (title: string) => ({ title, onClick: () => ran.push(title) });
    const actions = createActions(() => [
      {
        title: "Colors",
        panel: { title: "Colors", sections: [{ items: [item("Red")] }, { items: [item("Blue")] }] },
      },
      item("Duplicate"),
    ]);
    expect(actions.palette()?.keys).toEqual(["c", "d"]);
    expect(actions.active).toBeFalse();
    actions.open();
    expect(actions.hints()).toBeUndefined();
    actions.press("c");
    expect(actions.hints()?.title).toBe("Colors");
    actions.press("Escape");
    expect(actions.hints()).toBeUndefined();
    expect(actions.active).toBeTrue();
    for (const key of "cb") actions.press(key);
    expect(ran).toEqual(["Blue"]);
    expect(actions.active).toBeFalse();
  });

  test("other actions take unused letters", () => {
    expect(actionKeys(["Something", "Delete", "Another"])).toEqual(["a", "x", "b"]);
  });
});

describe("key hints", () => {
  test.each([
    [TREE, undefined, ""],
    [TREE, "node:A", ""],
    [TREE, "node:B", ""],
    [TREE, "node:B", "d"],
    [TREE, "node:B", "du"],
    [TREE, "edge:A->B#0", ""],
    [TREE, "node:A", "v"],
    [TREE, "node:A", "vjj"],
    [TREE, "node:A", "g"],
    [PRESETS.sequence, undefined, ""],
    [PRESETS.sequence, "participant:H", ""],
    [PRESETS.sequence, "event:5", ""],
  ])("every hint for %j from %s after %j does something", (code, from, typed) => {
    const start = () => {
      const state = setup(code, from);
      for (const key of typed) state.press(key);
      return state;
    };
    const snapshot = ({ editor, keys }: ReturnType<typeof setup>) =>
      JSON.stringify([editor.code, editor.selection, keys.visual, keys.hints()]);
    const listed = start()
      .keys.hints()
      .groups.map((group) => Object.entries(group));
    const changes = listed.slice(1).flat();
    for (const [keys, action] of listed.flat().filter(([, action]) => action)) {
      for (const key of keys.split(" ")) {
        if (key === "/") continue;
        const state = start();
        const before = snapshot(state);
        const presses = { "^r": ["ctrl+r"], Esc: ["Escape"] }[key] ?? [key];
        const results = presses.map((press) => state.press(press));
        expect(results, `${key}: ${action}`).not.toContain(null);
        if (!changes.some(([other]) => other === keys)) continue;
        const edits = results.some((result) => result?.edit);
        expect(edits || snapshot(state) !== before, `${key}: ${action}`).toBeTrue();
      }
    }
  });

  test("hints follow the selection and mode", () => {
    const { keys, press } = setup(TREE, "node:A");
    const actions = () => Object.assign({}, ...keys.hints().groups);
    expect(actions().s).toBeFalsy();
    expect(actions().u).toBeFalsy();
    press("j");
    expect(keys.hints().title).toBe("Link");
    expect(actions()["o A"]).toBeFalsy();
    press("v");
    press("j");
    expect(keys.hints().title).toBe("2 selected");
    expect(actions().o).toBe("switch active end");
  });
});

describe("search", () => {
  test("repeat wraps in either direction and extends a visual path", () => {
    const found = ["node:A", "node:C"];
    expect(repeatIndex(found, "node:A", true)).toBe(1);
    expect(repeatIndex(found, "node:C", false)).toBe(0);
    expect(repeatIndex(found, undefined, true)).toBe(1);
    const { editor, keys, press } = setup(TREE, "node:A");
    press("v");
    keys.jump("node:C");
    expect(editor.selection).toEqual(found);
  });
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

describe("multiline labels", () => {
  test("a node keeps the break through undo and redo", () => {
    const editor = new Editor({ code: TREE });
    editor.dispatch({ type: "renameNode", id: "A", label: "First<br/>Second" }, "canvas");
    editor.undo();
    expect(editor.code).toBe(TREE);
    editor.redo();
    expect(editor.result.flowchart!.nodeById.get("A")?.label).toBe("First<br/>Second");
  });
  test("a sequence message stays on one source line", () => {
    const editor = new Editor({ code: PRESETS.sequence });
    const eventId = editor.result.sequence!.events[0]!.entityId;
    editor.dispatch({ type: "seq.setEventText", eventId, text: "First<br/>Second" }, "canvas");
    expect(editor.result.sequence!.events[0]!.stmt.text.trim()).toBe("First<br/>Second");
  });
});

describe("visual selections", () => {
  test("steps extend the path and backtracking shrinks it", () => {
    const { editor, keys, press } = setup(TREE, "node:A");
    for (const key of "vjj") press(key);
    expect(keys.visual).toBeTrue();
    expect(editor.selection).toEqual(["node:A", "edge:A->B#0", "node:B"]);
    press("k");
    expect(editor.selection).toEqual(["node:A", "edge:A->B#0"]);
    press("o");
    expect(editor.selection).toEqual(["edge:A->B#0", "node:A"]);
    press("Escape");
    expect(keys.visual).toBeFalse();
    expect(editor.selection).toEqual(["node:A"]);
    expect(editor.code).toBe(TREE);
  });

  test.each(Object.values(PRESETS))("select all and delete in one undo step for %s", (code) => {
    const { editor, keys, press } = setup(code);
    const { nodes, links } = diagramOf(editor.result)!;
    press("*");
    expect(editor.selection).toEqual([...nodes, ...links].map((item) => item.id));
    press("x");
    expect(keys.visual).toBeFalse();
    expect(editor.code.trim()).toBe(code.split("\n")[0]!);
    press("u");
    expect(editor.code).toBe(code);
  });

  test("only the selected sequence messages are deleted", () => {
    const { editor, press } = setup(PRESETS.sequence);
    editor.setSelection(["event:4", "event:6"]);
    press("v");
    press("d");
    expect(diagramOf(editor.result)!.links.map((link) => link.label)).toEqual([
      "Rewrite label",
      "Source in sync",
    ]);
  });

  test("node jumps follow diagram order and v keeps the active end", () => {
    const { editor, press } = setup(TREE, "node:C");
    for (const key of "ggvww") press(key);
    expect(editor.selection).toEqual(["node:A", "node:B", "node:C"]);
    press("v");
    expect(editor.selection).toEqual(["node:C"]);
    press("G");
    expect(editor.selection).toEqual(["node:D"]);
    press("b");
    expect(editor.selection).toEqual(["node:C"]);
  });
});

describe("connecting a visual selection", () => {
  test.each(["v", "c"])("%s keeps the source when jumping to a clicked node", (sequence) => {
    const { editor, keys, press } = setup(TREE, "node:C");
    for (const key of sequence) press(key);
    keys.jump("node:D");
    expect(keys.visual).toBeTrue();
    expect(editor.selection).toEqual(["node:C", "node:D"]);
    press("c");
    expect(edges(editor)).toContain("C>D");
    expect(editor.selection).toEqual(["node:D"]);
    expect(keys.visual).toBeFalse();
    press("u");
    expect(editor.code).toBe(TREE);
  });

  test("c uses the first node of an existing visual path", () => {
    const { editor, keys, press } = setup(TREE, "node:C");
    press("v");
    keys.jump("node:B");
    press("c");
    expect(edges(editor)).toContain("C>B");
  });

  test("search previews extend the original path without collecting intermediate matches", () => {
    const { editor, keys, press } = setup(TREE, "node:C");
    press("v");
    const before = [...editor.selection];
    keys.jump("node:B", before);
    expect(editor.selection).toEqual(["node:C", "node:B"]);
    keys.jump("node:D", before);
    expect(editor.selection).toEqual(["node:C", "node:D"]);
    expect(keys.visual).toBeTrue();
    expect(editor.code).toBe(TREE);
    press("c");
    expect(edges(editor)).toContain("C>D");
  });
});

describe("splicing deleted nodes", () => {
  test.each(["", "\n"])(
    "deleting the middle of a chain preserves endpoints and undo, ending %j",
    (end) => {
      const code = "flowchart TD\n  A[Start] -.->|yes| B --> C[Finish]" + end;
      const { editor, press } = setup(code, "node:B");
      press("d");
      expect(edges(editor)).toEqual(["A>C"]);
      expect(editor.code).toContain("A -.->|yes| C");
      expect(editor.code).toContain("A[Start]");
      expect(editor.code).toContain("C[Finish]");
      expect(editor.code.endsWith("\n")).toBe(Boolean(end));
      press("u");
      expect(editor.code).toBe(code);
    },
  );

  test("deleting the decision keeps each branch label on its new connection", () => {
    const { editor, press } = setup(PRESETS.flowchart, "node:B");
    press("d");
    expect(edges(editor).sort()).toEqual(["A>C", "A>D", "C>E"]);
    expect(editor.code).toContain("A -->|Yes| C");
    expect(editor.code).toContain("A -->|No| D");
    press("u");
    expect(editor.code).toBe(PRESETS.flowchart);
  });

  test("branch labels override the incoming label across a deleted chain", () => {
    const { editor } = setup("flowchart TD\n A -->|Start| B -->|Yes| C --> D\n B --> E");
    editor.deleteEntities(["node:B", "node:C"]);
    expect(editor.code).toContain("A -->|Yes| D");
    expect(editor.code).toContain("A -->|Start| E");
  });

  test("reconnects across a deleted cycle without duplicates or loops", () => {
    const { editor } = setup(
      "flowchart TD\n A --> B --> C --> D\n C --> B\n C --> A\n E --> B\n A --> D\n C --> F",
    );
    editor.deleteEntities(["node:B", "node:C", "edge:B->C#0"]);
    expect(edges(editor).sort()).toEqual(["A>D", "A>F", "E>A", "E>D", "E>F"]);
  });

  test("deleting just a link leaves the endpoints disconnected", () => {
    const { editor, press } = setup(TREE, "edge:A->B#0");
    press("x");
    expect(edges(editor)).toEqual(["A>C", "B>D"]);
  });
});
