import type { Editor } from "./document.ts";
import { isTyping, listen } from "./dom.ts";
import { importMermaid } from "./paste.ts";

export function createTransfer(
  dialog: HTMLDialogElement,
  editor: Editor,
  done: () => void,
  signal: AbortSignal,
) {
  const find = <T extends HTMLElement>(selector: string) => dialog.querySelector<T>(selector)!;
  const input = find<HTMLTextAreaElement>("#mermaid-text");
  const dismiss = find<HTMLButtonElement>("#dismiss-transfer");
  const load = find<HTMLButtonElement>("#import");
  const notice = find("#paste-notice");
  let revision = 0;

  function reset() {
    revision++;
    load.disabled = false;
    notice.textContent = "";
  }

  function show(title: string, value?: string) {
    reset();
    const copying = value !== undefined;
    find("#transfer-title").textContent = title;
    input.readOnly = copying;
    input.value = value ?? "";
    input.placeholder = copying ? "" : "Paste Mermaid to load it automatically";
    dismiss.textContent = copying ? "Done" : "Cancel";
    load.hidden = copying;
    dialog.showModal();
    input.select();
  }

  const paste = () => show("Paste Mermaid");

  async function importText(text: string) {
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
      if (await importMermaid(editor, text, current)) {
        if (fromDialog) dialog.close();
        else done();
        return;
      }
    } catch {
      error = "Couldn’t load this diagram. Check the Mermaid syntax.";
    } finally {
      if (request === revision) load.disabled = false;
    }
    if (!current()) return;
    if (!fromDialog) {
      paste();
      input.value = text;
    }
    notice.textContent = error;
    input.select();
  }

  const on = listen(signal);
  on(dialog, "close", () => {
    input.value = "";
    done();
  });
  on(input, "input", (event) => {
    reset();
    if ((event as InputEvent).inputType === "insertFromPaste") void importText(input.value);
  });
  on(find("form"), "submit", (event) => {
    if (event.submitter === dismiss) return;
    event.preventDefault();
    if (!input.readOnly && !load.disabled) void importText(input.value);
  });
  on(document, "paste", (event) => {
    const text = event.clipboardData?.getData("text/plain");
    if (!text || event.defaultPrevented || dialog.open || isTyping(event)) return;
    event.preventDefault();
    void importText(text);
  });

  return { paste, copy: show };
}
