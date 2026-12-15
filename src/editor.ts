import { MermaidCanvasView } from "@visimer/dom";
import type { MermaidConfig } from "mermaid";
import { Editor, toMermaid } from "./document.ts";
import { createSearch, type Viewport } from "./find.ts";
import { createKeymap, type Press } from "./keys.ts";
import { createMenu } from "./popover.ts";
import { fitBelow, type Target } from "./spatial.ts";
import { themeConfig } from "./theme.ts";

function lazyMermaid() {
  let config: MermaidConfig;
  const load = async () => {
    const { default: mermaid } = await import("mermaid");
    mermaid.initialize(config);
    return mermaid;
  };
  return {
    initialize: (next: MermaidConfig) => void (config = next),
    render: async (id: string, code: string) => (await load()).render(id, toMermaid(code)),
    parse: async (code: string) => (await load()).parse(toMermaid(code)),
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

class Canvas extends MermaidCanvasView {
  override fitView() {
    super.fitView();
    const view = this as unknown as Viewport & { container: HTMLElement };
    const { container, svgSize } = view;
    if (!svgSize || !container.clientHeight) return;
    const top = parseFloat(getComputedStyle(container).paddingTop);
    const { scale, y } = fitBelow(top, container.clientHeight, svgSize.height, view.zoomScale);
    view.zoomTx = (container.clientWidth - svgSize.width * scale) / 2;
    view.zoomTy = y;
    view.zoomScale = scale;
    view.applyViewTransform();
    view.updatePopover();
  }
}

export function mountEditor(
  canvas: HTMLElement,
  searchBar: HTMLElement,
  value: string,
  signal: AbortSignal,
) {
  const editor = new Editor({ code: value });
  let selectRoot = true;
  editor.on("change", ({ origin }) => {
    if (origin === "api") selectRoot = true;
  });
  const view = new Canvas({
    editor,
    container: canvas,
    mermaid: lazyMermaid(),
    panZoom: true,
    debounceMs: 80,
    accentColor: "var(--base0b)",
    mermaidConfig: themeConfig(),
  });

  const locateTargets = () => locate(canvas);
  const keys = createKeymap(editor, locateTargets);
  const menu = createMenu(canvas, signal);
  editor.on("selectionChange", menu.reset);
  editor.on("change", menu.reset);
  const search = createSearch(searchBar, canvas, editor, view, locateTargets, keys.jump, signal);
  let pending: Press | undefined;
  let typed = "";

  function markSelection() {
    if (keys.visual) canvas.dataset.mode = "VISUAL · " + editor.selection.length;
    else delete canvas.dataset.mode;
    const cursor = keys.visual ? editor.selection.at(-1) : undefined;
    for (const g of canvas.querySelectorAll("[data-mw-entity]")) {
      const id = g.getAttribute("data-mw-entity");
      g.classList.toggle("mw-visual-cursor", id === cursor);
    }
  }

  editor.on("selectionChange", markSelection);
  view.on("render", ({ ok }) => {
    if (ok && selectRoot) {
      selectRoot = false;
      const root = editor.diagram?.root;
      if (root) editor.setSelection([root], "canvas");
    }
    if (ok) menu.refresh();
    markSelection();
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
    const index = editor.diagram?.links.findIndex((l) => l.id === editor.selection[0]) ?? -1;
    if (key === "x") keys.press("d");
    else menu.press(key);
    const reversed = !editor.selection.length && editor.diagram?.links[index];
    if (key === "r" && reversed) editor.setSelection([reversed.id], "canvas");
  }

  function prepareOverlayLabel(target: EventTarget | null) {
    if (!(target instanceof HTMLElement) || !target.matches(".mw-inplace-editor")) return;
    const text = target.innerText.trimEnd().replace(/\r?\n/g, "<br/>");
    if (target.textContent !== text) target.textContent = text;
  }

  function onCanvasKey(e: KeyboardEvent) {
    if (e.isComposing) return;
    const target = e.target as HTMLElement;
    if (target.isContentEditable) {
      if (e.key === "Enter" && e.shiftKey) {
        e.stopImmediatePropagation();
        return;
      }
      if (e.key === "Enter") prepareOverlayLabel(target);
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
    if (inMenu || (e.key === " " && !keys.visual && menu.open())) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const before = editor.code;
      if (inMenu) chooseFromMenu(e.key);
      redraw(before);
      return;
    }
    if (["/", "n", "N"].includes(e.key) && editor.diagram) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === "/") search.open();
      else search.repeat(e.key === "N");
      return;
    }
    const before = editor.code;
    const press = keys.press(redo ? "ctrl+r" : e.key);
    if (!press) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    markSelection();
    if (press.edit && editor.code === before) insert(press, view);
    else pending = press.edit ? press : undefined;
    redraw(before);
  }
  const options = { capture: true, signal };
  canvas.addEventListener("keydown", onCanvasKey, options);
  canvas.addEventListener(
    "click",
    (event) => {
      if (!(event.target instanceof Element)) return;
      const id = event.target.closest("[data-mw-entity]")?.getAttribute("data-mw-entity");
      if (!id || !ENTITY.test(id) || !keys.visual) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      keys.jump(id);
      canvas.focus({ preventScroll: true });
    },
    options,
  );
  canvas.addEventListener(
    "pointerdown",
    (event) => {
      if (
        event.target instanceof Element &&
        event.target.closest("[data-mw-entity], button, [contenteditable]")
      )
        return;
      keys.reset();
      markSelection();
    },
    options,
  );
  canvas.addEventListener(
    "focus",
    ({ target }) => {
      if (target instanceof HTMLElement && target.matches(".mw-inplace-editor")) {
        target.textContent = target.textContent.replace(/<br\s*\/?>/gi, "\n");
      }
    },
    options,
  );
  canvas.addEventListener("blur", ({ target }) => prepareOverlayLabel(target), options);
  const ignoreHover = (ignore: boolean) => () => canvas.toggleAttribute("data-keyboard", ignore);
  addEventListener("keydown", ignoreHover(true), options);
  addEventListener("pointermove", ignoreHover(false), options);
  addEventListener("pointerdown", ignoreHover(false), options);
  const { fonts } = document;
  function onFontsLoaded(event: FontFaceSetLoadEvent) {
    if (event.fontfaces.some((face) => face.family === "Inter")) view.setMermaidConfig({});
  }
  fonts.addEventListener("loadingdone", onFontsLoaded);
  canvas.focus({ preventScroll: true });

  signal.addEventListener(
    "abort",
    () => {
      fonts.removeEventListener("loadingdone", onFontsLoaded);
      view.destroy();
    },
    { once: true },
  );
  return editor;
}
