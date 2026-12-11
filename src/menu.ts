const PREFERRED: Record<string, string> = {
  "Node shape": "s",
  Colors: "c",
  Duplicate: "d",
  "Edit text": "e",
  Delete: "x",
  Arrow: "a",
  Stroke: "s",
  "Edge color": "c",
  "Animate edge": "m",
  "Edge curve (diagram-wide)": "u",
  "Reverse direction": "r",
  "Rename subgraph": "e",
  Rename: "e",
  "Rename class": "e",
  "Rename entity": "e",
  "Rename task": "e",
  "Participant type": "s",
  "Message type": "a",
  "Wrap in fragment": "w",
  "State type": "s",
  "Add note": "n",
  "Move to composite": "m",
  "Add member": "m",
  Annotation: "a",
  "Relation type": "a",
  "Cardinality (e.g. 1, 0..1, 1..*, *)": "c",
  "Add attribute": "a",
  "Source cardinality": "s",
  "Target cardinality": "t",
  "Make identifying (solid)": "i",
  "Make non-identifying (dashed)": "i",
  "Edit schedule (id, start, duration)": "s",
};

export const CHOICE_KEYS = [..."abcdefghijklmnopqrstuvwxyz1234567890"];

export function actionKeys(titles: string[]): string[] {
  const taken = new Set(titles.map((t) => PREFERRED[t]));
  const spare = CHOICE_KEYS.filter((k) => !taken.has(k));
  return titles.map((t) => PREFERRED[t] ?? spare.shift() ?? "");
}
