import type { Diagram } from "./diagrams.ts";
import type { Target } from "./spatial.ts";

export function matches({ nodes, links }: Diagram, query: string): string[] {
  const wanted = query.trim().toLowerCase().replaceAll("->", "→");
  if (!wanted) return [];
  const has = (...texts: string[]) => texts.some((text) => text.toLowerCase().includes(wanted));
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const end = (id: string) => {
    const name = id.slice(id.indexOf(":") + 1);
    return byId.get(id) ?? { name, label: name };
  };
  return [
    ...nodes.filter((n) => has(n.label, n.name)),
    ...links.filter((l) => {
      const [from, to] = [end(l.source), end(l.target)];
      return has(l.label, `${from.label} → ${to.label}`, `${from.name} → ${to.name}`);
    }),
  ].map((found) => found.id);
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
