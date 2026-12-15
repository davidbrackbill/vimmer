import { actionKeys, CHOICE_KEYS } from "./menu.ts";

export function createMenu(canvas: HTMLElement, signal: AbortSignal) {
  let popover: HTMLElement | null = null;
  let expanded: HTMLButtonElement | null = null;

  canvas.addEventListener(
    "click",
    (event) => {
      if (!(event.target instanceof Element)) return;
      const button = event.target.closest<HTMLButtonElement>(".mw-popover-btn.has-panel");
      if (!button) {
        if (event.target.closest(".mw-popover button")) expanded = null;
        return;
      }
      const previous = expanded;
      if (previous && previous !== button && previous.isConnected) previous.click();
      expanded = previous === button ? null : button;
      if (event.isTrusted && popover?.isConnected)
        queueMicrotask(() => {
          if (popover?.isConnected) label();
        });
    },
    { capture: true, signal },
  );

  const actions = () => [...popover!.querySelectorAll<HTMLElement>(":scope > .mw-popover-btn")];
  const choices = () => [...popover!.querySelectorAll<HTMLElement>(".mw-popover-cell")];
  const panel = () => popover!.querySelector(".mw-popover-panel");

  function label() {
    const open = panel();
    const keys = actionKeys(actions().map((b) => b.title));
    actions().forEach((button, i) => {
      if (open) delete button.dataset.key;
      else button.dataset.key = keys[i];
    });
    choices().forEach((cell, i) => (cell.dataset.key = CHOICE_KEYS[i]));
  }

  function close() {
    for (const element of popover?.querySelectorAll<HTMLElement>("[data-key]") ?? [])
      delete element.dataset.key;
    popover = null;
  }

  return {
    reset() {
      expanded = null;
      popover = null;
    },
    refresh() {
      const current = canvas.querySelector<HTMLElement>(".mw-popover");
      if (!current) return;
      if (expanded && !expanded.isConnected) {
        const title = expanded.title;
        expanded = null;
        const buttons = current.querySelectorAll<HTMLButtonElement>(".mw-popover-btn.has-panel");
        [...buttons].find((button) => button.title === title)?.click();
      }
      if (popover && popover !== current) {
        popover = current;
        label();
      }
    },
    get active() {
      return popover?.isConnected ?? false;
    },
    open() {
      popover = canvas.querySelector<HTMLElement>(".mw-popover");
      if (popover) label();
      return popover !== null;
    },
    press(key: string) {
      if (key === "Escape") {
        if (!panel()) return close();
        expanded?.click();
        return label();
      }
      const target = (panel() ? choices() : actions()).find((e) => e.dataset.key === key);
      if (!target) return;
      const opens = target.classList.contains("has-panel");
      target.click();
      if (opens) label();
      else close();
    },
  };
}
