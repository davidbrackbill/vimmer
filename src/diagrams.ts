import type {
  EditorOp,
  FlowGraph,
  FlowEdge,
  MermaidWysiwygEditor,
  ParseResult,
  SequenceGraph,
} from "@visimer/core";

export type Place = "child" | "sibling" | "before" | "alone";

const byId = <T extends { id: string }>(items: T[]) =>
  new Map(items.map((item) => [item.id, item]));

function indexNodes(items: { entityId: string; id: string; label: string }[]) {
  const nodes = items.map((n, index) => ({ id: n.entityId, name: n.id, label: n.label, index }));
  return { nodes, nodeById: byId(nodes) };
}

export interface Link {
  id: string;
  label: string;
  source: string;
  target: string;
}

export interface Diagram extends ReturnType<typeof indexNodes> {
  kind: "flowchart" | "sequence";
  links: Link[];
  linkById: Map<string, Link>;
  root: string | undefined;
  back(id: string): string | undefined;
  add(scratch: MermaidWysiwygEditor, place: Place, selected?: string): string | undefined;
  connect(source: string, target: string): EditorOp;
}

export const nameOf = (id: string) => id.slice(id.indexOf(":") + 1);

const created = (scratch: MermaidWysiwygEditor, op: EditorOp) => scratch.dispatch(op)?.created?.[0];

function insertBefore(scratch: MermaidWysiwygEditor, index: number, text: string) {
  const { start, indent } = scratch.result.lines[index]!;
  scratch.applyEdits([{ start, end: start, text: `${indent}${text}\n` }]);
  return `event:${index}`;
}

export function reconnect(edge: FlowEdge, target: string, label = edge.label): EditorOp {
  const { source, seg } = edge;
  const { line, arrowEnd } = seg;
  return { type: "connect", source, target, label: label ?? undefined, line, arrowEnd };
}

function retarget(scratch: MermaidWysiwygEditor, from: string, to: string) {
  const next = () =>
    scratch.result.flowchart?.edges.find((e) => e.target === from && e.source !== from);
  for (let edge = next(); edge; edge = next()) {
    scratch.dispatch({ type: "deleteEdge", edgeId: edge.entityId });
    scratch.dispatch(reconnect(edge, to));
  }
}

function flow({ nodes: items, edges }: FlowGraph): Diagram {
  const { nodes, nodeById } = indexNodes(items);
  const links = edges.map((l) => ({
    id: l.entityId,
    label: l.label ?? "",
    source: `node:${l.source}`,
    target: `node:${l.target}`,
  }));
  const linkById = byId(links);
  const parents = new Map<string, string>();
  for (const { source, target } of links) {
    if (source !== target && nodeById.has(source) && !parents.has(target))
      parents.set(target, source);
  }
  function wire(from: string, to: string): EditorOp {
    return { type: "connect", source: nameOf(from), target: nameOf(to) };
  }

  return {
    kind: "flowchart",
    nodes,
    nodeById,
    links,
    linkById,
    root: (nodes.find((n) => !parents.has(n.id)) ?? nodes[0])?.id,
    back: (id) => linkById.get(id)?.source ?? parents.get(id),
    connect: wire,
    add(scratch, place, selected) {
      if (place !== "alone" && selected && linkById.has(selected)) return;
      const id = created(scratch, { type: "addNode", label: "New" });
      if (!id || !selected || !nodeById.has(selected)) return id;
      const parent = parents.get(selected);
      if (place === "child") scratch.dispatch(wire(selected, id));
      if (place === "sibling" && parent) scratch.dispatch(wire(parent, id));
      if (place === "before") {
        retarget(scratch, nameOf(selected), nameOf(id));
        scratch.dispatch(wire(id, selected));
      }
      return id;
    },
  };
}

function sequence({ participants, events }: SequenceGraph): Diagram {
  const { nodes, nodeById } = indexNodes(participants);
  const links = events.map(({ entityId, stmt, lineIndex }) => {
    const [source, target] =
      stmt.kind === "message" ? [stmt.source, stmt.target] : [stmt.targets[0], stmt.targets[0]];
    return {
      id: entityId,
      lineIndex,
      label: stmt.text.trim(),
      source: `participant:${source}`,
      target: `participant:${target}`,
    };
  });
  const linkById = byId(links);
  function neighbor(id: string) {
    const i = nodeById.get(id)?.index ?? -1;
    return nodes[i + 1]?.id ?? nodes[i - 1]?.id ?? id;
  }
  function message(from: string, to: string, afterEvent?: string): EditorOp {
    return { type: "seq.addMessage", source: nameOf(from), target: nameOf(to), afterEvent };
  }

  return {
    kind: "sequence",
    nodes,
    nodeById,
    links,
    linkById,
    root: nodes[0]?.id,
    back(id) {
      const node = nodeById.get(id);
      if (node) return nodes[node.index - 1]?.id;
      const i = links.findIndex((l) => l.id === id);
      return links[i - 1]?.id ?? links[i]?.source;
    },
    connect: message,
    add(scratch, place, selected) {
      if (place === "sibling") return;
      if (place === "alone" || !selected) return created(scratch, { type: "seq.addParticipant" });
      const link = linkById.get(selected);
      if (!link) {
        if (place === "before") return;
        return created(scratch, message(selected, neighbor(selected)));
      }
      const { source, target, lineIndex } = link;
      if (place === "before") {
        return insertBefore(scratch, lineIndex, `${nameOf(source)}->>${nameOf(target)}: message`);
      }
      const reply = source === target ? neighbor(target) : source;
      return created(scratch, message(target, reply, selected));
    },
  };
}

export function diagramOf({ flowchart, sequence: messages }: ParseResult): Diagram | null {
  if (flowchart) return flow(flowchart);
  return messages ? sequence(messages) : null;
}

export function renamed(before: Diagram | null, after: Diagram | null, id: string) {
  if (!before || !after || before.nodes.length !== after.nodes.length) return;
  if (!before.nodeById.has(id) || after.nodeById.has(id)) return;
  const fresh = after.nodes.filter((n) => !before.nodeById.has(n.id));
  return fresh.length === 1 ? fresh[0]!.id : undefined;
}

export function toggleDirection(editor: MermaidWysiwygEditor) {
  const graph = editor.result.flowchart;
  if (!graph) return;
  const horizontal = graph.direction === "LR" || graph.direction === "RL";
  editor.dispatch({ type: "setDirection", direction: horizontal ? "TD" : "LR" }, "canvas");
}
