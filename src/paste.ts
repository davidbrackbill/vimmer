import { type MermaidWysiwygEditor, parse } from "@visimer/core";

export async function importMermaid(
  editor: MermaidWysiwygEditor,
  text: string,
  current: () => boolean,
) {
  const fenced = /^\s*```mermaid[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*```\s*$/i.exec(text);
  const code = fenced?.[1] ?? text;
  const { flowchart, sequence } = parse(code);
  if (!flowchart && !sequence) return false;
  const { default: mermaid } = await import("mermaid");
  const parsed = await mermaid.parse(code, { suppressErrors: true });
  if (!parsed || !current()) return false;
  editor.setCode(code, "api");
  return true;
}
