# Canvas dependency assessment

Keep `MermaidCanvasView` from `@visimer/dom` 1.2.0 while Vimmer supports both
keyboard and pointer editing. Replacing it would give us full control of focus,
shortcuts and actions. It would also make us responsible for the editing
behaviors below.

| Current owner | Responsibilities                                                                                                                                                |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mermaid       | Layout and SVG rendering                                                                                                                                        |
| Visimer Core  | Source edits, parsing, selection and history                                                                                                                    |
| Visimer DOM   | SVG matching, hit areas, inline editing, caret recovery, live resizing, pan and zoom, pointer gestures, sequence reordering, lifeline controls and node actions |
| Vimmer        | Vim commands, search, branch splicing, compound operations, paste, sharing and keyboard help                                                                    |

## What the dependency costs

The default flowchart requested 985 KB of minified JavaScript in Chromium,
or 258 KB when each script was compressed with gzip at level 9. The table
covers only the application chunk containing Vimmer and Visimer. Mermaid is
loaded separately. Sizes use decimal KB.

| DOM imports retained                  | Minified KB | Gzip KB | Maximum gzip saving |
| ------------------------------------- | ----------: | ------: | ------------------: |
| Current canvas                        |       187.5 |    53.2 |                   0 |
| Both SVG matching helpers and Popover |       111.1 |    33.1 |                20.1 |
| Both SVG matching helpers             |       108.4 |    32.3 |                20.8 |
| None                                  |       100.6 |    29.8 |                23.3 |

Measured at `14c4124` with Bun 1.4.5, minification and code splitting enabled.
For the import comparisons, the build substituted an external constructor
for the canvas and retained the named exports on the global object. These
are size estimates before adding any replacement implementation. The current
canvas accounts for at most 9% of initial compressed JavaScript.

## Where integration is fragile

- `canvas.ts` saves and restores private translation fields for search and
  overrides `fitView` to keep the diagram clear of the toolbar and key panel.
  Public pan and restore methods would remove this dependency.
- `canvas.ts` reads the private `actionsFor` and replaces `updatePopover` so
  the key panel can show the actions instead of the palette. Action letters
  depend on titles. A public action list with stable IDs would simplify this.
- Visimer clears the selection on any press outside the canvas, so
  `which-key.ts` hides presses on the key panel from it.
- The editor intercepts keys in capture phase, commits on Escape through
  blur and holds typed characters until the new label is ready. A configurable
  key handler and edit lifecycle events would reduce the overlap.
