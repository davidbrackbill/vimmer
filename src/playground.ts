import { toggleDirection } from "./diagrams.ts";
import { isTyping, listen, take } from "./dom.ts";
import { mountEditor } from "./editor.ts";
import { codeFromHash, nameFromHash, toHash } from "./hash.ts";
import { type PresetKey, PRESETS } from "./samples.ts";
import { editorThemeCss } from "./theme.ts";
import { createTransfer } from "./transfer.ts";

const URL_DELAY = 400;
const COPIED_DELAY = 1400;

export function mountPlayground(root: HTMLElement) {
  const find = <T extends HTMLElement = HTMLElement>(selector: string) =>
    root.querySelector<T>(selector)!;
  const listeners = new AbortController();
  const { signal } = listeners;
  const on = listen(signal);
  const capture = listen(signal, true);

  const palette = document.createElement("style");
  if (import.meta.hot) {
    palette.textContent = editorThemeCss();
    document.head.append(palette);
  }

  const { editor, view } = mountEditor(
    find("#canvas"),
    find("#search"),
    codeFromHash(location.hash) ?? PRESETS.flowchart,
    signal,
  );

  const controls = find(".mw-zoom-controls");
  controls.prepend(find<HTMLTemplateElement>("#canvas-controls").content.cloneNode(true));
  const help = find('[popovertarget="keys"]');
  controls.append(help);
  for (const button of controls.querySelectorAll<HTMLButtonElement>("button[title]")) {
    button.setAttribute("aria-label", button.title);
    button.removeAttribute("title");
  }
  for (const type of ["pointerdown", "click", "wheel"] as const) {
    on(controls, type, (event) => event.stopPropagation());
  }

  const keys = find("#keys");
  const menu = find("#samples-menu");
  const samples = find("#samples");
  capture(root, "keydown", (event) => {
    if (event.isComposing || event.ctrlKey || event.altKey || event.metaKey || event.repeat) return;
    if (isTyping(event)) return;
    if (event.key !== "?" && !(event.key === "Escape" && keys.matches(":popover-open"))) return;
    take(event);
    keys.togglePopover();
  });
  for (const [panel, button] of [
    [keys, help],
    [menu, samples],
  ] as const) {
    on(panel, "toggle", () => {
      const active = document.activeElement;
      if (!panel.matches(":popover-open") && (active === button || active === document.body))
        view.focus();
    });
  }

  on(find("#direction"), "click", () => {
    toggleDirection(editor);
    view.focus();
  });
  const syncDiagram = () => {
    root.dataset.diagram = editor.result.typeInfo?.id ?? "";
    find("#mermaid-preview").textContent = editor.source;
  };
  editor.on("change", syncDiagram);
  syncDiagram();

  const writeUrl = () =>
    history.replaceState(null, "", toHash(editor.source, nameFromHash(location.hash)));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const queueUrl = () => {
    clearTimeout(timer);
    timer = setTimeout(writeUrl, URL_DELAY);
  };
  editor.on("change", queueUrl);
  on(window, "hashchange", () => {
    const incoming = codeFromHash(location.hash);
    if (incoming !== null) editor.setCode(incoming, "api");
  });

  const showDiagram = () => {
    menu.hidePopover();
    view.focus();
  };
  const transfer = createTransfer(
    find<HTMLDialogElement>("#transfer"),
    editor,
    showDiagram,
    signal,
  );
  on(find("#paste"), "click", transfer.paste);

  function copies(selector: string, title: string, text: () => string) {
    const button = find(selector);
    on(button, "click", async () => {
      const value = text();
      try {
        await navigator.clipboard.writeText(value);
      } catch {
        transfer.copy(title, value);
        return;
      }
      button.toggleAttribute("data-copied", true);
      setTimeout(() => button.removeAttribute("data-copied"), COPIED_DELAY);
    });
  }
  copies("#copy", "Copy Mermaid", () => editor.source);
  copies("#share", "Copy link", () => {
    writeUrl();
    return location.href;
  });

  const restoreFocus = () => {
    if (signal.aborted || !document.hasFocus() || menu.matches(":popover-open")) return;
    if (document.activeElement === document.body) view.focus();
  };
  on(window, "focus", restoreFocus);
  on(root, "focusout", () => queueMicrotask(restoreFocus));
  capture(root, "click", (event) => {
    const button = (event.target as Element).closest("button");
    requestAnimationFrame(() => {
      if (signal.aborted || menu.matches(":popover-open") || !document.hasFocus()) return;
      if (button && button !== help && document.activeElement === button) view.focus();
      else restoreFocus();
    });
  });

  on(menu, "click", (e) => {
    const key = (e.target as HTMLElement).dataset.sample as PresetKey | undefined;
    if (!key) return;
    editor.setCode(PRESETS[key], "api");
    showDiagram();
  });

  return {
    destroy() {
      clearTimeout(timer);
      listeners.abort();
      palette.remove();
    },
  };
}
