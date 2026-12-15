import { diagramOf, reconnect, renamed, type Place } from "./diagrams.ts";
import { type EditorOptions, type FlowGraph, MermaidWysiwygEditor } from "@visimer/core";

function splice(graph: FlowGraph, removed: Set<string>, scratch: MermaidWysiwygEditor) {
  const outgoing = Map.groupBy(graph.edges, (edge) => edge.source);
  for (const [source, edges] of outgoing) {
    if (removed.has(source)) continue;
    const connected = new Set(edges.map((edge) => edge.target));
    for (const incoming of edges) {
      const { target, label } = incoming;
      if (!removed.has(target)) continue;
      const pending = new Map([[target, label]]);
      for (const [id, inherited] of pending) {
        for (const edge of outgoing.get(id) ?? []) {
          const next = edge.target;
          const branch = edge.label ?? inherited;
          if (removed.has(next)) {
            if (!pending.has(next)) pending.set(next, branch);
            continue;
          }
          if (source === next || connected.has(next)) continue;
          scratch.dispatch(reconnect(incoming, next, branch));
          connected.add(next);
        }
      }
    }
  }
}

export class Editor extends MermaidWysiwygEditor {
  diagram = diagramOf(this.result);

  constructor(options: EditorOptions = {}) {
    super(options);
    let held: string | undefined;
    this.on("selectionChange", ({ entityIds }) => (held = entityIds[0]));
    this.on("change", ({ result }) => {
      const previous = this.diagram;
      this.diagram = diagramOf(result);
      const moved = held && renamed(previous, this.diagram, held);
      if (moved) this.setSelection([moved], "canvas");
    });
  }

  add(place: Place, selected?: string) {
    const scratch = new MermaidWysiwygEditor({ code: this.code });
    const created = this.diagram?.add(scratch, place, selected);
    if (created) {
      this.setCode(scratch.code, "canvas");
      this.setSelection([created], "canvas");
    }
    return created;
  }

  override deleteEntities(
    ...[ids, origin = "canvas"]: Parameters<MermaidWysiwygEditor["deleteEntities"]>
  ) {
    const ended = this.code.endsWith("\n");
    const scratch = new MermaidWysiwygEditor({ code: ended ? this.code : `${this.code}\n` });
    const position = (id: string) => {
      if (id.startsWith("event:")) return Number(id.slice(6));
      if (id.startsWith("edge:")) return Number(id.split("#").at(-1));
      return -1;
    };
    scratch.deleteEntities([...ids].sort((a, b) => position(b) - position(a)));
    const graph = this.result.flowchart;
    const removed = new Set(ids.filter((id) => id.startsWith("node:")).map((id) => id.slice(5)));
    if (graph && removed.size) splice(graph, removed, scratch);
    this.setCode(ended ? scratch.code : scratch.code.replace(/\n$/, ""), origin);
  }
}
