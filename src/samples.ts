export const PRESETS: Record<PresetKey, string> = {
  flowchart: `flowchart TD
    A[Write a doc] --> B{Needs a diagram?}
    B -->|Yes| C[Click a node to edit]
    B -->|No| D[Keep writing]
    C --> E[Source stays in sync]`,
  sequence: `sequenceDiagram
    participant H as Human
    participant E as Editor
    participant D as Diagram
    H->>E: Click a node
    E->>D: Rewrite label
    D-->>E: Re-render
    E-->>H: Source in sync`,
};

export const TYPE_LABELS = {
  flowchart: "Flowchart",
  sequence: "Sequence",
} as const;

export type PresetKey = keyof typeof TYPE_LABELS;

export const PRESET_KEYS = Object.keys(TYPE_LABELS) as PresetKey[];
