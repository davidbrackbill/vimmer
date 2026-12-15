import { listen } from "./dom.ts";
import type { Choice, Hints } from "./hints.ts";

const KEYS: Record<string, string> = {
  Space: " ",
  Esc: "Escape",
  "↓": "ArrowDown",
  "↑": "ArrowUp",
  gg: "g",
  "^r": "r",
};

const cap = (key: string) => `<kbd>${key}</kbd>`;

function look({ swatch, svg, icon, glyph, label = "" }: Choice) {
  if (swatch) return `<i style="background: ${swatch}"></i>`;
  return (svg ?? icon ?? `<b>${glyph}</b>`) + label;
}

function markup({ title = "", groups = [], keys = [], sections = [] }: Partial<Hints>) {
  const letters = keys.values();
  const choices = sections.map(({ title: name = "", columns = 4, items }) => {
    const cells = items.map(
      (item) =>
        `<div title="${item.title}" class="${item.selected ? "selected" : ""}">${look(item)}${cap(letters.next().value ?? "")}</div>`,
    );
    return `${name && `<h3>${name}</h3>`}<section style="--columns: ${columns}">${cells.join("")}</section>`;
  });
  const lists = groups.map((group) => {
    const rows = Object.entries(group).filter(([, action]) => action);
    const row = ([names, action]: (typeof rows)[number]) =>
      `<div><dt>${names.split(" ").map(cap).join("")}</dt><dd>${action}</dd></div>`;
    return rows.length ? `<dl>${rows.map(row).join("")}</dl>` : "";
  });
  return `${title && `<h2>${title}</h2>`}${choices.join("")}${lists.join("")}`;
}

export function createWhichKey(
  panel: HTMLElement,
  canvas: HTMLElement,
  current: () => Hints,
  signal: AbortSignal,
) {
  let shown = "";
  let frame = 0;

  function update() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const { palette, choosing, ...hints } = current();
      panel.toggleAttribute("data-palette", Boolean(hints.sections ?? palette));
      const space = choosing ? "" : `<div>${cap("Space")}</div>`;
      const bottom = palette ? `<footer>${markup(palette)}${space}</footer>` : "";
      const only = palette && (panel.hidden || choosing);
      const next = only ? bottom : markup(hints) + bottom;
      if (next !== shown) panel.innerHTML = shown = next;
    });
  }

  function press(event: MouseEvent) {
    const target = event.target as Element;
    const name = (target.closest("kbd") ?? target.closest("div")?.querySelector("kbd"))
      ?.textContent;
    if (!name) return;
    const field = document.activeElement;
    const receiver = field?.matches("input, [contenteditable]") ? field : canvas;
    const init = {
      key: KEYS[name] ?? name,
      ctrlKey: name === "^r",
      bubbles: true,
      cancelable: true,
    };
    if (target.closest("footer section")) {
      receiver.dispatchEvent(new KeyboardEvent("keydown", { ...init, key: " " }));
    }
    receiver.dispatchEvent(new KeyboardEvent("keydown", init));
  }

  const on = listen(signal, true);
  for (const type of ["keydown", "click", "focusin", "focusout"] as const) on(window, type, update);
  on(window, "pointerdown", (event) => {
    if (panel.contains(event.target as Node)) event.stopPropagation();
  });
  on(panel, "mousedown", (event) => event.preventDefault());
  on(panel, "click", press);
  return update;
}
