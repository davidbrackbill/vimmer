const FIRST_RENDER = /\/(mermaid\.core|flowDiagram-\w+|dagre-[A-Z0-9]+)\.mjs$/;

const { metafile } = await Bun.build({
  entrypoints: ["src/index.html"],
  outdir: "dist-web",
  minify: true,
  splitting: true,
  metafile: true,
});
const { outputs } = metafile!;

const needed = new Set(
  Object.keys(outputs).filter((name) => FIRST_RENDER.test(outputs[name]!.entryPoint ?? "")),
);
if (!needed.size) throw new Error("no Mermaid chunks found to preload");
for (const name of needed)
  for (const { path, kind } of outputs[name]!.imports)
    if (kind === "import-statement") needed.add(path);

const page = Bun.file("dist-web/index.html");
const html = await page.text();
const links = [...needed]
  .filter((name) => !html.includes(name))
  .map((name) => `<link rel="modulepreload" crossorigin href="${name}">`);
await page.write(html.replace("</head>", `${links.join("")}</head>`));
console.log(`built dist-web, preloading ${links.length} chunks`);

export {};
