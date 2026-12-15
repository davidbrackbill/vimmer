import type { Editor } from "./document.ts";
import type { MermaidCanvasView } from "@visimer/dom";
import { matches, panToward, repeatIndex } from "./search.ts";
import type { Target } from "./spatial.ts";

export interface Viewport {
  zoomScale: number;
  zoomTx: number;
  zoomTy: number;
  hasUserView: boolean;
  svgSize: { width: number; height: number } | null;
  applyViewTransform(): void;
  updatePopover(): void;
}

export function createSearch(
  bar: HTMLElement,
  canvas: HTMLElement,
  editor: Editor,
  view: MermaidCanvasView,
  locate: () => Target[],
  jump: (id: string, from?: readonly string[]) => void,
  signal: AbortSignal,
) {
  const input = bar.querySelector("input")!;
  const viewport = view as unknown as Viewport;
  let before: { selection: string[]; x: number; y: number; moved: boolean };
  let found: string[] = [];
  let index = 0;
  let query = "";

  function moveTo(x: number, y: number, moved: boolean) {
    Object.assign(viewport, { zoomTx: x, zoomTy: y, hasUserView: moved });
    viewport.applyViewTransform();
  }

  function show(from: readonly string[] = before.selection) {
    const id = found[index];
    if (!id) {
      moveTo(before.x, before.y, before.moved);
      editor.setSelection(before.selection, "canvas");
      return;
    }
    const target = locate().find((t) => t.id === id);
    const pan = target && panToward(target, canvas.getBoundingClientRect());
    if (pan) moveTo(viewport.zoomTx + pan.dx, viewport.zoomTy + pan.dy, true);
    jump(id, from);
  }

  function update() {
    found = editor.diagram ? matches(editor.diagram, input.value) : [];
    index = 0;
    show();
  }

  function onKey(e: KeyboardEvent) {
    if (e.isComposing) return;
    const next = e.key === "ArrowDown" || (e.ctrlKey && e.key === "n");
    const previous = e.key === "ArrowUp" || (e.ctrlKey && e.key === "p");
    if (!next && !previous && e.key !== "Enter" && e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    if (next || previous) {
      if (!found.length) return;
      index = (index + (next ? 1 : found.length - 1)) % found.length;
      return show();
    }
    if (e.key === "Escape") {
      found = [];
      show();
    } else if (found.length) query = input.value;
    bar.hidden = true;
    canvas.focus({ preventScroll: true });
  }

  input.addEventListener("input", update, { signal });
  input.addEventListener("keydown", onKey, { signal });
  input.addEventListener("blur", () => (bar.hidden = true), { signal });

  return {
    repeat(backward: boolean) {
      const { diagram } = editor;
      if (!query || !diagram) return;
      found = matches(diagram, query);
      if (!found.length) return;
      index = repeatIndex(found, editor.selection.at(-1), backward);
      show(editor.selection);
    },
    open() {
      const { zoomTx: x, zoomTy: y, hasUserView: moved } = viewport;
      before = { selection: [...editor.selection], x, y, moved };
      found = [];
      input.value = "";
      bar.hidden = false;
      input.focus();
    },
  };
}
