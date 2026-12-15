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

const FIT_MARGIN = 12;

interface Size {
  width: number;
  height: number;
}

export function fitInside(
  pane: Size,
  inset: { top: number; right: number },
  { width, height }: Size,
  scale: number,
) {
  const free = pane.width - inset.right;
  const widest = inset.right ? (free - FIT_MARGIN * 2) / width : scale;
  const tallest = (pane.height - inset.top - FIT_MARGIN) / height;
  const fitted = Math.min(scale, Math.max(Math.min(widest, tallest), 0.1));
  return {
    scale: fitted,
    x: Math.min((pane.width - width * fitted) / 2, free - FIT_MARGIN - width * fitted),
    y: Math.max((pane.height - height * fitted) / 2, inset.top),
  };
}
