import { Prec } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { MermaidCodeMirror } from "@visimer/codemirror";
import { MermaidCanvasView } from "@visimer/dom";
import type { MermaidConfig } from "mermaid";
import { diagramOf, renamed } from "./diagrams.ts";
import { Editor } from "./document.ts";
import { createSearch } from "./find.ts";
import { createKeymap, type Press } from "./keys.ts";
import { createMenu } from "./popover.ts";
import type { Target } from "./spatial.ts";
import { type Skin, themeConfig } from "./theme.ts";

function lazyMermaid() {
  let config: MermaidConfig;
  const load = async () => {
    const { default: mermaid } = await import("mermaid");
    mermaid.initialize(config);
    return mermaid;
  };
  return {
    initialize: (next: MermaidConfig) => void (config = next),
    render: async (id: string, code: string) => (await load()).render(id, code),
    parse: async (code: string) => (await load()).parse(code),
  };
}

function center(element: Element) {
  if (element instanceof SVGPathElement) {
    const middle = element.getPointAtLength(element.getTotalLength() / 2);
    return middle.matrixTransform(element.getScreenCTM()!);
  }
  const box = element.getBoundingClientRect();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

const ENTITY = /^(node|edge|participant|event):/;

function above(a: Element, b: Element) {
  const first = a.getBoundingClientRect();
  const second = b.getBoundingClientRect();
  return (first.top - second.top || first.height - second.height) < 0;
}

function locate(canvas: Element): Target[] {
  const found = new Map<string, Element>();
  for (const element of canvas.querySelectorAll("[data-mw-entity]")) {
    const id = element.getAttribute("data-mw-entity")!;
    if (!ENTITY.test(id)) continue;
    const kept = found.get(id);
    const better =
      !kept ||
      element instanceof SVGPathElement ||
      (id.startsWith("participant:") && above(element, kept));
    if (better) found.set(id, element);
  }
  return [...found].map(([id, element]) => {
    const { x, y } = center(element);
    return { id, x, y };
  });
}

function insert({ edit, caret }: Press, view: MermaidCanvasView) {
  view.editEntityLabel(edit!);
  const field = document.activeElement as HTMLElement | null;
  if (!caret || !field?.isContentEditable) return;
  const selection = getSelection()!;
  selection.selectAllChildren(field);
  if (caret === "start") selection.collapseToStart();
  else selection.collapseToEnd();
}

export function mountEditor(
  code: HTMLElement,
  canvas: HTMLElement,
  searchBar: HTMLElement,
  value: string,
  skin: Skin,
) {
  const editor = new Editor({ code: value });
  let diagram = diagramOf(editor.result);
  let held: string | undefined;
  let selectRoot = true;
  editor.on("selectionChange", ({ entityIds }) => (held = entityIds[0]));
  editor.on("change", ({ origin, result }) => {
    const next = diagramOf(result);
    const moved = held && renamed(diagram, next, held);
    diagram = next;
    if (moved) editor.setSelection([moved], "canvas");
    if (origin === "api") selectRoot = true;
  });
  const view = new MermaidCanvasView({
    editor,
    container: canvas,
    mermaid: lazyMermaid(),
    panZoom: true,
    debounceMs: 80,
    accentColor: "var(--demo-action)",
    mermaidConfig: themeConfig(skin),
  });

  const leave = () => {
    const entity = editor.entityAt(pane.view.state.selection.main.head);
    if (entity) editor.setSelection([entity], "code");
    canvas.focus({ preventScroll: true });
    return true;
  };
  const pane = new MermaidCodeMirror(code, editor, [
    EditorView.lineWrapping,
    Prec.high(keymap.of([{ key: "Escape", run: leave }])),
    EditorView.contentAttributes.of({ "aria-label": "Mermaid source" }),
  ]);

  const keys = createKeymap(editor, () => locate(canvas));
  const menu = createMenu(canvas);
  const search = createSearch(searchBar, canvas, editor, view, () => locate(canvas));
  let pending: Press | undefined;
  let typed = "";

  function markSource() {
    for (const g of canvas.querySelectorAll("[data-mw-entity]"))
      g.classList.toggle("mw-connect-source", g.getAttribute("data-mw-entity") === keys.source);
  }

  view.on("render", ({ ok }) => {
    if (ok && selectRoot) {
      selectRoot = false;
      const root = diagram?.root;
      if (root) editor.setSelection([root], "canvas");
    }
    markSource();
    const press = pending;
    pending = undefined;
    if (ok && press) {
      insert(press, view);
      if (typed) document.execCommand("insertText", false, typed);
    }
    typed = "";
  });

  function redraw(before: string) {
    if (editor.code !== before) void view.render();
  }

  function chooseFromMenu(key: string) {
    const index = diagram?.links.findIndex((l) => l.id === editor.selection[0]) ?? -1;
    if (key === "x") keys.press("d");
    else menu.press(key);
    const reversed = !editor.selection.length && diagram?.links[index];
    if (key === "r" && reversed) editor.setSelection([reversed.id], "canvas");
  }

  function onCanvasKey(e: KeyboardEvent) {
    if (e.isComposing) return;
    const target = e.target as HTMLElement;
    if (target.isContentEditable) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        canvas.focus({ preventScroll: true });
      }
      if (e.key === "Enter") setTimeout(() => canvas.focus({ preventScroll: true }));
      return;
    }
    if (target.closest("button, input, select, textarea")) return;
    const redo = e.ctrlKey && e.key === "r";
    if (e.metaKey || e.altKey || (e.ctrlKey && !redo)) return;
    if (pending) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key.length === 1 && !e.ctrlKey) typed += e.key;
      return;
    }
    if (e.key === "Tab" || e.key === "Shift") return;
    const inMenu = menu.active;
    if (inMenu || (e.key === "v" && menu.open())) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const before = editor.code;
      if (inMenu) chooseFromMenu(e.key);
      redraw(before);
      return;
    }
    if (e.key === "/" && diagram) {
      e.preventDefault();
      e.stopImmediatePropagation();
      search.open();
      return;
    }
    const before = editor.code;
    const press = keys.press(redo ? "ctrl+r" : e.key);
    if (!press) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    markSource();
    if (press.edit && editor.code === before) insert(press, view);
    else pending = press.edit ? press : undefined;
    redraw(before);
  }
  canvas.addEventListener("keydown", onCanvasKey, true);
  const listeners = new AbortController();
  const options = { capture: true, signal: listeners.signal };
  const ignoreHover = (ignore: boolean) => () => canvas.toggleAttribute("data-keyboard", ignore);
  addEventListener("keydown", ignoreHover(true), options);
  addEventListener("pointermove", ignoreHover(false), options);
  addEventListener("pointerdown", ignoreHover(false), options);
  document.fonts.addEventListener("loadingdone", () => view.setMermaidConfig({}), options);
  canvas.focus({ preventScroll: true });

  return {
    editor,
    setSkin: (next: Skin) => view.setMermaidConfig(themeConfig(next)),
    destroy() {
      canvas.removeEventListener("keydown", onCanvasKey, true);
      listeners.abort();
      search.destroy();
      pane.destroy();
      view.destroy();
    },
  };
}
