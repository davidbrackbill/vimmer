import { importMermaid } from "../src/paste.ts";
import { toggleDirection } from "../src/diagrams.ts";
import { describe, expect, test } from "bun:test";
import { MermaidWysiwygEditor } from "@visimer/core";
import { codeFromHash, encodeCode, nameFromHash, toHash } from "../src/hash.ts";
import { type PresetKey, PRESETS } from "../src/samples.ts";
import { fitInside } from "../src/spatial.ts";

describe("share links", () => {
  test("source survives the trip through the URL", () => {
    const code = "flowchart TD\n  A[héllo → 世界] -->|a+b/c?| B";
    const encoded = encodeCode(code);
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(codeFromHash(`#code=${encoded}`)).toBe(code);
  });

  test("a name travels beside the source", () => {
    const name = "a & b = code=x + 100%.mmd";
    const hash = toHash("flowchart TD", name);
    expect(nameFromHash(hash)).toBe(name);
    expect(codeFromHash(hash)).toBe("flowchart TD");
  });

  test("an unnamed diagram keeps Visimer's link format", () => {
    const hash = toHash("flowchart TD", "");
    expect(hash).toBe(`#code=${encodeCode("flowchart TD")}`);
    expect(nameFromHash(hash)).toBe("");
  });

  test("older links with a divider still load", () => {
    const hash = toHash("flowchart TD", "a.mmd") + "&split=62.5";
    expect(nameFromHash(hash)).toBe("a.mmd");
    expect(codeFromHash(hash)).toBe("flowchart TD");
  });

  test.each(["", "#other", "#code=a"])("%j carries no source", (hash) => {
    expect(codeFromHash(hash)).toBeNull();
  });
});

describe("samples", () => {
  const keys = Object.keys(PRESETS) as PresetKey[];

  test.each(keys)("%s parses as its diagram type", (key) => {
    expect(new MermaidWysiwygEditor({ code: PRESETS[key] }).result.typeInfo?.id).toBe(key);
  });

  test("the page offers every sample", async () => {
    const html = await Bun.file(`${import.meta.dir}/../src/index.html`).text();
    for (const key of keys) {
      expect(html).toContain(`data-sample="${key}"`);
    }
  });
});

describe("flowchart direction", () => {
  test("the sample starts top down", () => {
    expect(new MermaidWysiwygEditor({ code: PRESETS.flowchart }).result.flowchart?.direction).toBe(
      "TD",
    );
  });
  test.each(["graph", "flowchart"])("%s keeps its contents and supports undo", (keyword) => {
    const code = `${keyword} TD\n A[TD] --> B[LR]`;
    const editor = new MermaidWysiwygEditor({ code });
    toggleDirection(editor);
    expect(editor.code).toBe(code.replace(" TD", " LR"));
    toggleDirection(editor);
    expect(editor.code).toBe(code);
    editor.undo();
    expect(editor.result.flowchart?.direction).toBe("LR");
  });
  test("sequence messages stay in their original top-to-bottom order", () => {
    const editor = new MermaidWysiwygEditor({ code: PRESETS.sequence });
    toggleDirection(editor);
    expect(editor.code).toBe(PRESETS.sequence);
  });
});

describe("fitting the diagram", () => {
  const PANE = { width: 1280, height: 720 };

  test("a tall diagram shrinks to stay below the toolbar", () => {
    const fit = fitInside(PANE, { top: 76, right: 0 }, { width: 800, height: 1264 }, 0.54);
    expect(fit).toEqual({ scale: 0.5, x: 440, y: 76 });
  });

  test("a short diagram keeps its size and stays centered", () => {
    const fit = fitInside(PANE, { top: 76, right: 0 }, { width: 200, height: 200 }, 2);
    expect(fit).toEqual({ scale: 2, x: 440, y: 160 });
  });

  test.each([
    [400, 440],
    [800, 188],
  ])("a diagram %i wide moves only as far as the keybindings need", (width, x) => {
    const fit = fitInside(PANE, { top: 76, right: 280 }, { width, height: 200 }, 1);
    expect(fit).toEqual({ scale: 1, x, y: 260 });
  });

  test("a wide diagram shrinks to stay beside the keybindings", () => {
    const fit = fitInside(PANE, { top: 76, right: 280 }, { width: 1952, height: 200 }, 0.7);
    expect(fit).toEqual({ scale: 0.5, x: 12, y: 310 });
  });
});

describe("paste import", () => {
  test("a valid paste switches diagram types in either direction and supports undo", async () => {
    const editor = new MermaidWysiwygEditor({ code: PRESETS.flowchart });
    expect(await importMermaid(editor, PRESETS.sequence, () => true)).toBeTrue();
    expect(editor.result.typeInfo?.id).toBe("sequence");
    const graph = "graph LR\n  A --> B";
    expect(await importMermaid(editor, "```mermaid\n" + graph + "\n```", () => true)).toBeTrue();
    expect(editor.result.typeInfo?.id).toBe("flowchart");
    expect(editor.code).toBe(graph);
    editor.undo();
    expect(editor.code).toBe(PRESETS.sequence);
  });

  test.each(["", 'pie\n "A" : 1', "flowchart TD\n A[", "sequenceDiagram\n A->>", "plain text"])(
    "invalid or unsupported input %j preserves the current diagram",
    async (text) => {
      const editor = new MermaidWysiwygEditor({ code: PRESETS.flowchart });
      expect(await importMermaid(editor, text, () => true)).toBeFalse();
      expect(editor.code).toBe(PRESETS.flowchart);
    },
  );

  test("discarded paste results cannot overwrite the diagram", async () => {
    const editor = new MermaidWysiwygEditor({ code: PRESETS.flowchart });
    expect(await importMermaid(editor, PRESETS.sequence, () => false)).toBeFalse();
    expect(editor.code).toBe(PRESETS.flowchart);
  });
});
