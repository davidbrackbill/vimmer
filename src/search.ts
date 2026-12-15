import { nameOf, type Diagram } from "./diagrams.ts";
import type { Target } from "./spatial.ts";

export function matches({ nodes, links, nodeById }: Diagram, query: string): string[] {
  const wanted = query.trim().toLowerCase().replaceAll("->", "→");
  if (!wanted) return [];
  const has = (text: string) => text.toLowerCase().includes(wanted);
  const fallback = (name: string) => ({ name, label: name });
  const endpoint = (id: string) => nodeById.get(id) ?? fallback(nameOf(id));
  const found: string[] = [];
  for (const { id, label, name } of nodes) {
    if (has(label) || has(name)) found.push(id);
  }
  for (const { id, label, source, target } of links) {
    const from = endpoint(source);
    const to = endpoint(target);
    if (has(label) || has(`${from.label} → ${to.label}`) || has(`${from.name} → ${to.name}`))
      found.push(id);
  }
  return found;
}

export function repeatIndex(found: string[], current: string | undefined, backward: boolean) {
  const index = current ? found.indexOf(current) : -1;
  if (index < 0) return backward ? found.length - 1 : 0;
  return (index + (backward ? -1 : 1) + found.length) % found.length;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const MARGIN = 24;

export function panToward({ x, y }: Omit<Target, "id">, box: Box) {
  const inside =
    x >= box.x + MARGIN &&
    x <= box.x + box.width - MARGIN &&
    y >= box.y + MARGIN &&
    y <= box.y + box.height - MARGIN;
  return inside ? null : { dx: box.x + box.width / 2 - x, dy: box.y + box.height / 2 - y };
}
