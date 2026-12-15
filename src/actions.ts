import type { PopoverAction } from "@visimer/dom";
import type { Hints, Menu } from "./hints.ts";

const PREFERRED: Record<string, string> = {
  "Node shape": "s",
  Colors: "c",
  Duplicate: "d",
  "Edit text": "e",
  Delete: "x",
  "Line style": "s",
  "Edge color": "c",
  "Reverse direction": "r",
  "Rename subgraph": "e",
  "Participant type": "s",
  "Message type": "a",
  "Wrap in fragment": "w",
  "Add note": "n",
};

const CHOICE_KEYS = [..."abcdefghijklmnopqrstuvwxyz1234567890"];

export function actionKeys(titles: string[]): string[] {
  const taken = new Set(titles.map((t) => PREFERRED[t]));
  const spare = CHOICE_KEYS.filter((k) => !taken.has(k));
  return titles.map((t) => PREFERRED[t] ?? spare.shift() ?? "");
}

const EDITING = ["Edit text", "Rename"];
const LINE = ["Stroke", "Arrow", "Edge curve (diagram-wide)", "Animate edge"];

export function arrange(actions: PopoverAction[]): PopoverAction[] {
  const rest = actions.filter(({ title }) => ![...EDITING, ...LINE].includes(title));
  const line = LINE.flatMap((name) => actions.filter(({ title }) => title === name));
  if (!line.length) return rest;
  const sections = line.flatMap(({ title, panel }) =>
    (panel?.sections ?? []).map((section) => ({ ...section, title })),
  );
  const title = "Line style";
  return [{ title, icon: actions[0]?.icon, panel: { title, sections } }, ...rest];
}

export function createActions(current: () => PopoverAction[]) {
  let menus: Menu[] = [];
  const reset = () => void (menus = []);

  function palette(): Menu | undefined {
    const items = current();
    const keys = actionKeys(items.map((item) => item.title));
    return items.length
      ? { title: "", keys, sections: [{ columns: items.length, items }] }
      : undefined;
  }

  return {
    reset,
    palette,
    get active() {
      return menus.length > 0;
    },
    open() {
      const menu = palette();
      if (menu) menus = [menu];
      return Boolean(menu);
    },
    hints(): Hints | undefined {
      return menus[1] && { ...menus[1], groups: [{ Esc: "back" }] };
    },
    press(key: string) {
      if (key === "Escape") return void menus.pop();
      const { keys, sections } = menus.at(-1)!;
      const item = sections.flatMap((section) => section.items)[keys.indexOf(key)];
      if (item?.panel) {
        const { title, items = [], sections = [{ items }] } = item.panel;
        menus.push({ title, sections, keys: CHOICE_KEYS });
      } else if (item) {
        reset();
        item.onClick?.();
      }
    },
  };
}
