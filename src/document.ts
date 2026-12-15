import { diagramOf, reconnect, renamed, type Place } from "./diagrams.ts";
import { type EditorOptions, type FlowEdge, MermaidWysiwygEditor } from "@visimer/core";

const MERMAID_TYPED =
  /^([ \t]*(?:participant|actor)[ \t]+[^@\r\n]+?)[ \t]*(@\{[^}\r\n]*\})([ \t]+as[ \t]+.*)$/gm;
const VISIMER_TYPED =
  /^([ \t]*(?:participant|actor)[ \t]+.+?)([ \t]+as[ \t]+.+?)[ \t]*(@\{[^}\r\n]*\})[ \t]*$/gm;

export const toVisimer = (code: string) => code.replace(MERMAID_TYPED, "$1$3$2");
export const toMermaid = (code: string) => code.replace(VISIMER_TYPED, "$1$3$2");

function splice(edges: FlowEdge[], removed: Set<string>, scratch: MermaidWysiwygEditor) {
  const outgoing = Map.groupBy(edges, (edge) => edge.source);

  function connectThrough(incoming: FlowEdge, connected: Set<string>) {
    const pending = new Map([[incoming.target, incoming.label]]);
    for (const [id, inherited] of pending) {
      for (const { target, label } of outgoing.get(id) ?? []) {
        const branch = label ?? inherited;
        if (removed.has(target)) {
          if (!pending.has(target)) pending.set(target, branch);
        } else if (!connected.has(target)) {
          scratch.dispatch(reconnect(incoming, target, branch));
          connected.add(target);
        }
      }
    }
  }

  for (const [source, links] of outgoing) {
    if (removed.has(source)) continue;
    const connected = new Set([source, ...links.map((edge) => edge.target)]);
    for (const edge of links) {
      if (removed.has(edge.target)) connectThrough(edge, connected);
    }
  }
}

export class Editor extends MermaidWysiwygEditor {
  diagram = diagramOf(this.result);

  constructor(options: EditorOptions = {}) {
    super({ ...options, code: options.code && toVisimer(options.code) });
    let held: string | undefined;
    this.on("selectionChange", ({ entityIds }) => (held = entityIds[0]));
    this.on("change", ({ result }) => {
      const previous = this.diagram;
      this.diagram = diagramOf(result);
      const moved = held && renamed(previous, this.diagram, held);
      if (moved) this.setSelection([moved], "canvas");
    });
  }

  get source() {
    return toMermaid(this.code);
  }

  override setCode(...[code, origin]: Parameters<MermaidWysiwygEditor["setCode"]>) {
    super.setCode(toVisimer(code), origin);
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
    scratch.deleteEntities(ids.toSorted((a, b) => position(b) - position(a)));
    const graph = this.result.flowchart;
    const removed = new Set(ids.filter((id) => id.startsWith("node:")).map((id) => id.slice(5)));
    if (graph && removed.size) splice(graph.edges, removed, scratch);
    this.setCode(ended ? scratch.code : scratch.code.replace(/\n$/, ""), origin);
  }
}
