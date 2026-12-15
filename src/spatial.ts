export interface Target {
  id: string;
  x: number;
  y: number;
}

export type Motion = "h" | "j" | "k" | "l";

const UNIT: Record<Motion, [number, number]> = {
  h: [-1, 0],
  j: [0, 1],
  k: [0, -1],
  l: [1, 0],
};

export function nearest(targets: Target[], from: string, motion: Motion): string | undefined {
  const origin = targets.find((t) => t.id === from);
  if (!origin) return undefined;
  const [ux, uy] = UNIT[motion];
  const ahead: { id?: string; score: number } = { score: Infinity };
  const wide = { ...ahead };
  for (const { id, x, y } of targets) {
    const along = (x - origin.x) * ux + (y - origin.y) * uy;
    if (id === from || along <= 4) continue;
    const across = Math.abs((x - origin.x) * uy - (y - origin.y) * ux);
    const best = across > along * 2 ? wide : ahead;
    const score = along + across * 2;
    if (score < best.score) {
      best.id = id;
      best.score = score;
    }
  }
  return ahead.id ?? wide.id;
}

const FIT_MARGIN = 28;

export function fitBelow(top: number, pane: number, diagram: number, scale: number) {
  const fitted = Math.min(scale, Math.max((pane - top - FIT_MARGIN) / diagram, 0.1));
  return { scale: fitted, y: Math.max((pane - diagram * fitted) / 2, top) };
}
