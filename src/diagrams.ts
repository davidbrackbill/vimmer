import type {
  EditorOp,
  GanttGraph,
  MermaidWysiwygEditor,
  ParseResult,
  SequenceGraph,
  Span,
} from "@visimer/core";

export type Place = "child" | "sibling" | "before" | "alone";

const precedes = (place: Place) => place === "before" || place === "sibling";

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
  connect?(source: string, target: string): EditorOp;
}

interface Wiring {
  nodes: Item[];
  links: Link[];
  addNode: EditorOp;
  connect(source: string, target: string): EditorOp;
  retarget(scratch: MermaidWysiwygEditor, from: string, to: string): void;
}

const nameOf = (id: string) => id.slice(id.indexOf(":") + 1);

const created = (scratch: MermaidWysiwygEditor, op: EditorOp) => scratch.dispatch(op)!.created![0]!;

function insertLine(scratch: MermaidWysiwygEditor, index: number, text: string, before: boolean) {
  const line = scratch.result.lines[index]!;
  const at = before ? line.start : line.end;
  const added = `${line.indent}${text}`;
  scratch.applyEdits([{ start: at, end: at, text: before ? `${added}\n` : `\n${added}` }]);
  return before ? index : index + 1;
}

function graph({ nodes, links, addNode, connect, retarget }: Wiring): Diagram {
  const isNode = (id: string) => nodes.some((n) => n.id === id);
  const parentOf = (id: string) =>
    links.find((l) => l.target === id && l.source !== id && isNode(l.source))?.source;
  const wire = (source: string, target: string) => connect(nameOf(source), nameOf(target));

  return {
    nodes,
    links,
    root: (nodes.find((n) => !parentOf(n.id)) ?? nodes[0])?.id,
    back: (id) => links.find((l) => l.id === id)?.source ?? parentOf(id),
    connect: wire,
    add(scratch, place, selected) {
      if (place !== "alone" && links.some((l) => l.id === selected)) return;
      const node = selected && isNode(selected) ? selected : undefined;
      const parent = node && parentOf(node);
      const id = created(scratch, addNode);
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

const retargetSpans =
  (
    read: (result: ParseResult) => {
      source: string;
      target: string;
      stmt: { targetSpan: Span };
    }[],
  ) =>
  (scratch: MermaidWysiwygEditor, from: string, to: string) =>
    scratch.applyEdits(
      read(scratch.result)
        .filter((l) => l.target === from && l.source !== from)
        .map((l) => ({ ...l.stmt.targetSpan, text: to })),
    );

function retargetEdges(scratch: MermaidWysiwygEditor, from: string, to: string) {
  const incoming = () =>
    scratch.result.flowchart!.edges.find((e) => e.target === from && e.source !== from);
  for (let edge = incoming(); edge; edge = incoming()) {
    const { entityId, source, label, seg } = edge;
    scratch.dispatch({ type: "deleteEdge", edgeId: entityId });
    scratch.dispatch({
      type: "connect",
      source,
      target: to,
      label: label ?? undefined,
      line: seg.line,
      arrowEnd: seg.arrowEnd,
    });
  }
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
      if (precedes(place)) {
        const text = `${source}->>${target}: message`;
        return `event:${insertLine(scratch, events[index]!.lineIndex, text, true)}`;
      }
      const reply = source === target ? neighbor(target) : source;
      return created(scratch, { ...message(target, reply), afterEvent: selected } as EditorOp);
    },
  };
}

function gantt({ tasks }: GanttGraph): Diagram {
  const nodes = tasks.map((t) => ({ id: t.entityId, name: t.name, label: t.name }));
  return {
    nodes,
    links: [],
    root: nodes[0]?.id,
    back: (id) => nodes[nodes.findIndex((n) => n.id === id) - 1]?.id,
    add(scratch, place, selected) {
      const task = tasks.find((t) => t.entityId === selected);
      if (!task || place === "alone") return created(scratch, { type: "gantt.addTask" });
      return `task:${insertLine(scratch, task.lineIndex, "New task :1d", precedes(place))}`;
    },
  };
}

export function diagramOf(result: ParseResult): Diagram | null {
  const { flowchart, state, classGraph, er } = result;
  if (flowchart)
    return graph({
      nodes: flowchart.nodes.map((n) => ({ id: n.entityId, name: n.id, label: n.label })),
      links: flowchart.edges.map((e) => ({
        id: e.entityId,
        label: e.label ?? "",
        source: `node:${e.source}`,
        target: `node:${e.target}`,
      })),
      addNode: { type: "addNode", label: "New" },
      connect: (source, target) => ({ type: "connect", source, target }),
      retarget: retargetEdges,
    });
  if (state)
    return graph({
      nodes: state.states.map((s) => ({ id: s.entityId, name: s.id, label: s.label })),
      links: state.transitions.map((t) => ({
        id: t.entityId,
        label: t.label ?? "",
        source: `state:${t.source}`,
        target: `state:${t.target}`,
      })),
      addNode: { type: "st.addState", label: "New" },
      connect: (source, target) => ({ type: "st.connect", source, target }),
      retarget: retargetSpans((r) => r.state!.transitions),
    });
  if (classGraph)
    return graph({
      nodes: classGraph.classes.map((c) => ({ id: c.entityId, name: c.id, label: c.label })),
      links: classGraph.relations.map((r) => ({
        id: r.entityId,
        label: r.label ?? "",
        source: `class:${r.source}`,
        target: `class:${r.target}`,
      })),
      addNode: { type: "cl.addClass" },
      connect: (source, target) => ({ type: "cl.connect", source, target }),
      retarget: retargetSpans((r) => r.classGraph!.relations),
    });
  if (er)
    return graph({
      nodes: er.entities.map((e) => ({ id: e.entityId, name: e.id, label: e.label })),
      links: er.relations.map((r) => ({
        id: r.entityId,
        label: r.label,
        source: `entity:${r.source}`,
        target: `entity:${r.target}`,
      })),
      addNode: { type: "er.addEntity" },
      connect: (source, target) => ({ type: "er.connect", source, target }),
      retarget: retargetSpans((r) => r.er!.relations),
    });
  if (result.sequence) return sequence(result.sequence);
  if (result.gantt) return gantt(result.gantt);
  return null;
}

export function renamed(before: Diagram | null, after: Diagram | null, id: string) {
  if (!before || !after || before.nodes.length !== after.nodes.length) return;
  const had = new Set(before.nodes.map((n) => n.id));
  const has = new Set(after.nodes.map((n) => n.id));
  if (!had.has(id) || has.has(id)) return;
  const fresh = after.nodes.filter((n) => !had.has(n.id));
  return fresh.length === 1 ? fresh[0]!.id : undefined;
}
