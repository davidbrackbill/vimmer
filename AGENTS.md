# AGENTS.md

Notes for working on vimmer. The code says what it does; this file covers what it
doesn't.

## Layout

- `src/keys.ts` handles Vim commands.
- `src/diagrams.ts` maps flowcharts and sequences to nodes and links.
- `src/document.ts` keeps one diagram per revision and groups compound edits
  into one undo step. Visimer Core 1.2.0 needs a trailing newline during
  deletion to avoid overlapping edits.
  Visimer writes a participant's type after its alias; Mermaid reads it before.
  `code` keeps Visimer's order and `source` gives Mermaid's.
- `src/editor.ts` connects keyboard and pointer events to the canvas.
- `src/canvas.ts` is the only file that touches Visimer's private viewport. It
  measures rendered entities for `src/spatial.ts` to choose motion targets.
- `src/search.ts` matches text and `src/search-box.ts` runs the search box.
- `src/actions.ts` picks letters for Visimer's node and link actions and runs
  them after Space. Visimer's own floating palette never shows.
- `src/hints.ts` lists the keys that work in the current state and
  `src/which-key.ts` draws them and presses the one you click. Add a hint when
  adding a key to `src/keys.ts`.
- `src/transfer.ts` runs the paste and copy dialog.
- `src/playground.ts` manages controls, sharing and the URL fragment.
  The copy button previews Mermaid source.
- `src/vimmer.css` defines the colours. `src/theme.ts` passes them to Mermaid
  when the page loads, so reload after changing one.
- The theme, samples, share format and logo derive from Visimer's playground.
  See `src/visimer.LICENSE` and [the canvas assessment](docs/canvas.md).
- `bun run web` serves the editor with Bun's dev server and hot reload.
- Visimer is a published dependency, not a fork.

## Rules

- No browser tests. Don't add or run them.
- No code comments. A Claude Code hook (`.claude/hooks/no-comments.ts`,
  registered in `.claude/settings.json`) rejects an edit that leaves one in a
  JavaScript or TypeScript file. CI doesn't check this.
- `bun run check` is the CI gate: oxfmt, oxlint, `tsc`, and
  `bun test`.
- Bun is the only runtime and package manager; Node isn't needed. `mise.toml`
  picks the Bun version, and `bunfig.toml` runs Node-shebang tools (oxlint,
  oxfmt, tsc) on Bun.

## Gotchas

- `src/tsconfig.json` gives the app DOM types and no Bun types; the root one
  covers tests and hooks.
- The view handles some keys itself (Enter edits, Delete, Escape, undo), so
  `editor.ts` listens in the capture phase and stops the keys it takes. In a
  label editor the view reverts on Escape; `editor.ts` blurs instead, which
  commits.
- The view redraws after a debounce, so a new node's label editor opens on the
  next `render` event.
- WebKit can collect `document.fonts` along with its listeners. `editor.ts` holds
  a reference until teardown so the canvas redraws when Inter loads.
