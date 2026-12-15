import type {
  EditorOp,
  FlowGraph,
  FlowEdge,
  MermaidWysiwygEditor,
  ParseResult,
  SequenceGraph,
} from "@visimer/core";

export type Place = "child" | "sibling" | "before" | "alone";

export interface Item {
  id: string;
  name: string;
  label: string;
}

export interface Link {
  id: string;
  label: string;
  source: string;
  target: string;
}

export interface Diagram {
  nodes: Item[];
  links: Link[];
  root: string | undefined;
  back(id: string): string | undefined;
  add(scratch: MermaidWysiwygEditor, place: Place, selected?: string): string | undefined;
  connect(source: string, target: string): EditorOp;
}

const nameOf = (id: string) => id.slice(id.indexOf(":") + 1);

const created = (scratch: MermaidWysiwygEditor, op: EditorOp) => scratch.dispatch(op)!.created![0]!;

function insertBefore(scratch: MermaidWysiwygEditor, index: number, text: string) {
  const { start, indent } = scratch.result.lines[index]!;
  scratch.applyEdits([{ start, end: start, text: `${indent}${text}\n` }]);
  return `event:${index}`;
}

export function reconnect(edge: FlowEdge, target: string, label = edge.label): EditorOp {
  const { line, arrowEnd } = edge.seg;
  return {
    type: "connect",
    source: edge.source,
    target,
    label: label ?? undefined,
    line,
    arrowEnd,
  };
}

function retarget(scratch: MermaidWysiwygEditor, from: string, to: string) {
  const next = () =>
    scratch.result.flowchart!.edges.find((e) => e.target === from && e.source !== from);
  for (let edge = next(); edge; edge = next()) {
    scratch.dispatch({ type: "deleteEdge", edgeId: edge.entityId });
    scratch.dispatch(reconnect(edge, to));
  }
}

function flow({ nodes: items, edges }: FlowGraph): Diagram {
  const nodes = items.map((n) => ({ id: n.entityId, name: n.id, label: n.label }));
  const links = edges.map((l) => ({
    id: l.entityId,
    label: l.label ?? "",
    source: `node:${l.source}`,
    target: `node:${l.target}`,
  }));
  const ids = new Set(nodes.map((n) => n.id));
  const parents = new Map<string, string>();
  for (const { source, target } of links) {
    if (source !== target && ids.has(source) && !parents.has(target)) parents.set(target, source);
  }
  const wire = (source: string, target: string): EditorOp => ({
    type: "connect",
    source: nameOf(source),
    target: nameOf(target),
  });

  return {
    nodes,
    links,
    root: (nodes.find((n) => !parents.has(n.id)) ?? nodes[0])?.id,
    back: (id) => links.find((l) => l.id === id)?.source ?? parents.get(id),
    connect: wire,
    add(scratch, place, selected) {
      if (place !== "alone" && links.some((l) => l.id === selected)) return;
      const node = selected && ids.has(selected) ? selected : undefined;
      const parent = node && parents.get(node);
      const id = created(scratch, { type: "addNode", label: "New" });
      if (place === "child" && node) scratch.dispatch(wire(node, id));
      if (place === "sibling" && parent) scratch.dispatch(wire(parent, id));
      if (place === "before" && node) {
        retarget(scratch, nameOf(node), nameOf(id));
        scratch.dispatch(wire(id, node));
      }
      return id;
    },
  };
}

function sequence({ participants, events }: SequenceGraph): Diagram {
  const nodes = participants.map((p) => ({ id: p.entityId, name: p.id, label: p.label }));
  const links = events.map(({ entityId, stmt }) => {
    const [source, target] =
      stmt.kind === "message" ? [stmt.source, stmt.target] : [stmt.targets[0], stmt.targets[0]];
    return {
      id: entityId,
      label: stmt.text.trim(),
      source: `participant:${source}`,
      target: `participant:${target}`,
    };
  });
  const neighbor = (name: string) => {
    const i = participants.findIndex((p) => p.id === name);
    return (participants[i + 1] ?? participants[i - 1] ?? participants[i]!).id;
  };
  const message = (source: string, target: string): EditorOp => ({
    type: "seq.addMessage",
    source,
    target,
  });

  return {
    nodes,
    links,
    root: nodes[0]?.id,
    back(id) {
      const i = links.findIndex((l) => l.id === id);
      if (i >= 0) return links[i - 1]?.id ?? links[i]!.source;
      return nodes[nodes.findIndex((n) => n.id === id) - 1]?.id;
    },
    connect: (source, target) => message(nameOf(source), nameOf(target)),
    add(scratch, place, selected) {
      if (place === "alone" || !selected) return created(scratch, { type: "seq.addParticipant" });
      const index = events.findIndex((e) => e.entityId === selected);
      const link = links[index];
      if (!link) {
        if (place === "before") return;
        const name = nameOf(selected);
        return created(scratch, message(name, neighbor(name)));
      }
      const source = nameOf(link.source);
      const target = nameOf(link.target);
      if (place === "before" || place === "sibling") {
        const text = `${source}->>${target}: message`;
        return insertBefore(scratch, events[index]!.lineIndex, text);
      }
      const reply = source === target ? neighbor(target) : source;
      return created(scratch, { ...message(target, reply), afterEvent: selected } as EditorOp);
    },
  };
}

export function diagramOf({ flowchart, sequence: messages }: ParseResult): Diagram | null {
  if (flowchart) return flow(flowchart);
  return messages ? sequence(messages) : null;
}

export function renamed(before: Diagram | null, after: Diagram | null, id: string) {
  if (!before || !after || before.nodes.length !== after.nodes.length) return;
  const had = new Set(before.nodes.map((n) => n.id));
  const has = new Set(after.nodes.map((n) => n.id));
  if (!had.has(id) || has.has(id)) return;
  const fresh = after.nodes.filter((n) => !had.has(n.id));
  return fresh.length === 1 ? fresh[0]!.id : undefined;
}

export function toggleDirection(editor: MermaidWysiwygEditor) {
  const graph = editor.result.flowchart;
  if (!graph) return;
  const horizontal = graph.direction === "LR" || graph.direction === "RL";
  editor.dispatch({ type: "setDirection", direction: horizontal ? "TD" : "LR" }, "canvas");
}
