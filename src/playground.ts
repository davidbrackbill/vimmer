import { toggleDirection } from "./diagrams.ts";
import { mountEditor } from "./editor.ts";
import { codeFromHash, nameFromHash, toHash } from "./hash.ts";
import { importMermaid } from "./paste.ts";
import { type PresetKey, PRESETS, TYPE_LABELS } from "./samples.ts";
import { editorThemeCss, type Skin } from "./theme.ts";

const URL_DELAY = 400;
const COPIED_DELAY = 1400;

export function mountPlayground(root: HTMLElement) {
  const find = <T extends HTMLElement = HTMLElement>(selector: string) =>
    root.querySelector<T>(selector)!;
  const listeners = new AbortController();
  const { signal } = listeners;

  const palette = document.createElement("style");
  if (import.meta.hot) {
    palette.textContent = editorThemeCss();
    document.head.append(palette);
  }

  const skin: Skin = "dark";
  root.dataset.skin = skin;
  const canvas = find("#canvas");
  const focusCanvas = () => canvas.focus({ preventScroll: true });
  const mounted = mountEditor(
    canvas,
    find("#search"),
    codeFromHash(location.hash) ?? PRESETS.flowchart,
    skin,
  );
  const { editor } = mounted;

  const help = document.createElement("button");
  help.type = "button";
  help.className = "mw-zoom-btn";
  help.textContent = "?";
  help.title = "Keybindings";
  help.setAttribute("popovertarget", "keys");
  const controls = find(".mw-zoom-controls");
  controls.prepend(find<HTMLTemplateElement>("#canvas-controls").content.cloneNode(true));
  controls.append(help);
  for (const button of controls.querySelectorAll<HTMLButtonElement>("button[title]")) {
    button.setAttribute("aria-label", button.title);
    button.removeAttribute("title");
  }
  for (const type of ["pointerdown", "click", "wheel"]) {
    controls.addEventListener(type, (event) => event.stopPropagation(), { signal });
  }

  const keys = find("#keys");
  help.setAttribute("aria-keyshortcuts", "?");
  root.addEventListener(
    "keydown",
    (event) => {
      if (event.isComposing || event.ctrlKey || event.altKey || event.metaKey || event.repeat)
        return;
      if (
        event.target instanceof Element &&
        event.target.closest("input, textarea, [contenteditable], dialog")
      )
        return;
      if (event.key === "?") {
        event.preventDefault();
        event.stopPropagation();
        keys.togglePopover();
      } else if (event.key === "Escape" && keys.matches(":popover-open")) {
        event.preventDefault();
        event.stopPropagation();
        keys.hidePopover();
      }
    },
    { capture: true, signal },
  );
  keys.addEventListener(
    "toggle",
    (e) => {
      const idle = [help, document.body].includes(document.activeElement as HTMLElement);
      if ((e as ToggleEvent).newState === "closed" && idle) focusCanvas();
    },
    { signal },
  );

  const direction = find<HTMLButtonElement>("#direction");
  direction.addEventListener(
    "click",
    () => {
      toggleDirection(editor);
      focusCanvas();
    },
    { signal },
  );
  const syncDiagram = () => {
    const graph = editor.result.flowchart;
    direction.hidden = !graph;
    if (graph) {
      const current = graph.direction ?? "TD";
      const horizontal = current === "LR" || current === "RL";
      direction.setAttribute(
        "aria-label",
        horizontal ? "Switch to top-down layout" : "Switch to left-to-right layout",
      );
    }
    const sequence = Boolean(editor.result.sequence);
    find("#new-entity").textContent = sequence ? "add a participant" : "add an unconnected node";
    find("#append-entity").textContent = sequence ? "add a message or reply" : "add a child";
    find("#sibling-entity").textContent = sequence
      ? "insert a message before this one"
      : "add a sibling";
    find("#before-entity").textContent = sequence
      ? "insert before the selected message"
      : "insert a node before";
    find("#connect-entities").textContent = sequence
      ? "send a message between selected participants"
      : "connect first selected node to active node";
    const type = editor.result.typeInfo?.id as PresetKey;
    find("#mermaid-preview").textContent = editor.code;
    find("#graph-type").textContent = TYPE_LABELS[type] ?? "Graphs";
  };
  editor.on("change", syncDiagram);
  syncDiagram();

  const name = find<HTMLInputElement>("#name");
  name.value = nameFromHash(location.hash);
  const writeUrl = () => history.replaceState(null, "", toHash(editor.code, name.value));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const queueUrl = () => {
    clearTimeout(timer);
    timer = setTimeout(writeUrl, URL_DELAY);
  };
  editor.on("change", queueUrl);
  name.addEventListener("input", queueUrl, { signal });
  name.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Enter" || e.key === "Escape") focusCanvas();
    },
    { signal },
  );
  addEventListener(
    "hashchange",
    () => {
      const incoming = codeFromHash(location.hash);
      if (incoming === null) return;
      name.value = nameFromHash(location.hash);
      editor.setCode(incoming, "api");
    },
    { signal },
  );

  function copies(selector: string, text: () => string) {
    const button = find(selector);
    button.addEventListener(
      "click",
      async () => {
        const value = text();
        try {
          await navigator.clipboard.writeText(value);
        } catch {
          showTransfer(selector === "#copy" ? "Copy Mermaid" : "Copy link", value);
          return;
        }
        button.toggleAttribute("data-copied", true);
        setTimeout(() => button.removeAttribute("data-copied"), COPIED_DELAY);
      },
      { signal },
    );
  }
  copies("#copy", () => editor.code);
  copies("#share", () => {
    writeUrl();
    return location.href;
  });

  const samples = find<HTMLButtonElement>("#samples");
  const menu = find("#samples-menu");
  const showMenu = (open: boolean) => {
    menu.hidden = !open;
    samples.setAttribute("aria-expanded", String(open));
  };
  const restoreFocus = () => {
    if (signal.aborted || !document.hasFocus() || !menu.hidden) return;
    if (document.activeElement === document.body) focusCanvas();
  };
  window.addEventListener("focus", restoreFocus, { signal });
  root.addEventListener("focusout", () => queueMicrotask(restoreFocus), { signal });
  root.addEventListener(
    "click",
    (event) => {
      const button = (event.target as Element).closest("button");
      requestAnimationFrame(() => {
        if (signal.aborted || !menu.hidden || !document.hasFocus()) return;
        if (button && button !== help && document.activeElement === button) focusCanvas();
        else restoreFocus();
      });
    },
    { capture: true, signal },
  );

  const dialog = find<HTMLDialogElement>("#transfer");
  const input = find<HTMLTextAreaElement>("#mermaid-text");
  const dismiss = find<HTMLButtonElement>("#dismiss-transfer");
  const load = find<HTMLButtonElement>("#import");
  const notice = find("#paste-notice");
  let revision = 0;
  function showTransfer(title: string, value?: string) {
    showMenu(false);
    revision++;
    load.disabled = false;
    const copying = value !== undefined;
    find("#transfer-title").textContent = title;
    input.readOnly = copying;
    input.value = value ?? "";
    input.placeholder = copying ? "" : "Paste Mermaid to load it automatically";
    dismiss.textContent = copying ? "Done" : "Cancel";
    load.hidden = copying;
    notice.textContent = "";
    dialog.showModal();
    input.select();
  }
  dismiss.addEventListener("click", () => dialog.close(), { signal });
  dialog.addEventListener(
    "close",
    () => {
      input.value = "";
      focusCanvas();
    },
    { signal },
  );
  const openPaste = () => showTransfer("Paste Mermaid");
  find("#paste").addEventListener("click", openPaste, { signal });
  async function importInput(text: string) {
    const fromDialog = dialog.open;
    const before = editor.code;
    const request = ++revision;
    const current = () =>
      !signal.aborted &&
      dialog.open === fromDialog &&
      request === revision &&
      editor.code === before;
    if (fromDialog) load.disabled = true;
    let error = "Enter a valid Mermaid flowchart or sequence diagram.";
    try {
      const imported = await importMermaid(editor, text, current);
      if (imported) {
        if (fromDialog) dialog.close();
        else {
          showMenu(false);
          focusCanvas();
        }
        return;
      }
    } catch {
      error = "Couldn’t load this diagram. Check the Mermaid syntax.";
    } finally {
      if (request === revision) load.disabled = false;
    }
    if (!current()) return;
    if (!fromDialog) {
      openPaste();
      input.value = text;
    }
    notice.textContent = error;
    input.select();
  }
  input.addEventListener(
    "input",
    (event) => {
      revision++;
      load.disabled = false;
      notice.textContent = "";
      if ((event as InputEvent).inputType === "insertFromPaste") void importInput(input.value);
    },
    { signal },
  );
  document.addEventListener(
    "paste",
    (event) => {
      if (
        event.defaultPrevented ||
        (event.target instanceof Element &&
          event.target.closest("input, textarea, [contenteditable]"))
      )
        return;
      const text = event.clipboardData?.getData("text/plain");
      if (!text || dialog.open) return;
      event.preventDefault();
      void importInput(text);
    },
    { signal },
  );
  find("#transfer form").addEventListener(
    "submit",
    (event) => {
      event.preventDefault();
      if (!input.readOnly && !load.disabled) void importInput(input.value);
    },
    { signal },
  );

  samples.addEventListener("click", () => showMenu(Boolean(menu.hidden)), { signal });
  menu.addEventListener(
    "click",
    (e) => {
      const key = (e.target as HTMLElement).dataset.sample as PresetKey | undefined;
      if (!key) return;
      editor.setCode(PRESETS[key], "api");
      showMenu(false);
      focusCanvas();
    },
    { signal },
  );
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (!samples.parentElement!.contains(e.target as Node)) showMenu(false);
    },
    { signal },
  );
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "Escape" || menu.hidden) return;
      showMenu(false);
      focusCanvas();
    },
    { signal },
  );

  return {
    destroy() {
      clearTimeout(timer);
      listeners.abort();
      mounted.destroy();
      palette.remove();
    },
  };
}
