# @adp/diagram-engine

The **drawing engine** behind the editor: a small `DiagramEngine` interface and its implementation on
[`@joint/core`](https://www.jointjs.com/) (open source, MPL-2.0).

- The only package in the repo that imports JointJS.
- Browser-only (SVG measuring, pointer events). Load it client-side (`next/dynamic` with `ssr: false`).
- Depends on `@adp/diagram-model` for the document format.

```ts
import { JointDiagramEngine, type DiagramEngine } from '@adp/diagram-engine';
```

---

## Mental model

Think of the engine as a **controlled component that owns its own internal state while you edit**:

```
DiagramDoc ──load()──▶  engine (JointJS graph + paper)  ──onChange(doc)──▶  app (draft, undo, autosave)
     ▲                                                                          │
     └──────────────────────────── load() again only on mode/undo/approve ─────┘
```

- `load(doc)` replaces everything and does **not** fire `onChange`.
- User edits fire `onChange(doc)` (debounced 250 ms) with the full current `DiagramDoc`.
- The app should **not** call `load()` after its own `onChange` — that would reset selection and tools on every edit.
  Reload only when the source changes for another reason (mode switch, undo/redo, approval, restore).

The UI never touches JointJS. Replacing the engine (another library, canvas, WebGL) means writing one new class that
implements `DiagramEngine`; the app and the saved data do not change.

---

## API

### Create

```ts
const engine = new JointDiagramEngine({
  container: hostDiv, // must have a size; the paper fills it
  readOnly: false,
  resolveAsset: (id) => assets.get(id), // { id, name, dataClasses } for drawing
  onChange: (doc) => saveDraft(doc), // debounced, user edits only
  onSelect: (sel) => setSelection(sel), // { kind: 'shape' | 'connector', id } | null
  onZoom: (scale) => setZoom(scale),
});
```

`EngineOptions` = `container`, `readOnly?`, `resolveAsset`, plus `EngineCallbacks` (`onChange?`, `onSelect?`,
`onZoom?`). Callbacks are read once — pass stable functions or go through a ref (see `apps/web/.../Canvas.tsx`).

### `DiagramEngine` methods

| Group     | Method                                         | Notes                                                                                               |
| --------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Document  | `load(doc, { ghostIds? })`                     | replace canvas; `ghostIds` = removed items shown for review (not editable, not exported to `toDoc`) |
|           | `toDoc()`                                      | current `DiagramDoc` (ghosts excluded, positions rounded)                                           |
| Modes     | `setReadOnly(bool)`                            | turns editing tools and interaction on/off                                                          |
|           | `setMarks(record)`                             | `cellId → 'added' \| 'modified' \| 'removed'`; `{}` clears                                          |
|           | `setPrivacy(bool)`                             | colour shapes by data class                                                                         |
|           | `refreshAssets()`                              | re-read names/data classes after the inventory changes                                              |
| Editing   | `addShapeAtClientPoint(type, x, y, assetId?)`  | used by drag-and-drop; drops into a group under the point                                           |
|           | `addShapeAtCenter(type, assetId?)`             | click/keyboard add; small cascade so shapes do not stack                                            |
|           | `updateShape(id, { type?, label?, assetId? })` | redraws text/icon/decor                                                                             |
|           | `updateConnector(id, { label?, style? })`      |                                                                                                     |
|           | `removeSelected()`                             | removing a group keeps its children                                                                 |
|           | `select(sel)`, `getSelection()`                |                                                                                                     |
| View      | `zoomBy(f)`, `zoomToFit()`, `getZoom()`        | zoom 0.2–3                                                                                          |
| Export    | `exportSVG()`                                  | standalone SVG string (colours resolved, no grid/tools/selection)                                   |
|           | `exportPNG(scale = 2)`                         | `Promise<Blob>` via canvas                                                                          |
| Lifecycle | `destroy()`                                    | remove listeners and DOM                                                                            |

Other exports: `ICONS` (24×24 stroke icon paths per `ShapeType`, also used by the palette), `OVERLAY_CSS`,
`DIAGRAM_TOKENS` / `DiagramToken` (theme variables, see Theming), and the
types `AssetDisplay`, `Selection`, `ShapePatch`, `ConnectorPatch`, `EngineCallbacks`, `EngineOptions`.

---

## What the user can do

| Interaction      | How                                                                                    |
| ---------------- | -------------------------------------------------------------------------------------- |
| Select           | click a shape or line; click empty canvas to clear                                     |
| Move             | drag a shape (snaps to an 8 px grid)                                                   |
| Put into a group | drop a shape on a `host`/`zone`; drag it out to remove it; groups grow to fit children |
| Resize a group   | corner handle (custom `ResizeTool`, never smaller than its children)                   |
| Connect          | select a shape → drag the blue **+** to another shape                                  |
| Reconnect / bend | select a line → drag its ends, drag the line to add bends, × to delete                 |
| Pan              | drag empty canvas, or mouse wheel / trackpad scroll                                    |
| Zoom             | Ctrl/⌘ + wheel or pinch (zooms at the pointer)                                         |

Keyboard shortcuts (Delete, undo/redo, Esc) live in the app, not the engine.

---

## Internals

### Shapes (`shapes.ts`)

| JointJS type    | Used for        | Markup                                                                                      |
| --------------- | --------------- | ------------------------------------------------------------------------------------------- |
| `adp.Asset`     | every node type | fixed 168×60 card: body, icon tile, icon, label (asset name), sublabel (asset id), warn dot |
| `adp.Container` | `host`, `zone`  | dashed box, icon + title top-left, asset id top-right                                       |
| `standard.Link` | connectors      | 1.5 px line, arrow at target, optional label with white background                          |

The model keeps our fields as custom props (`shapeType`, `assetId`, `docLabel`, `connStyle`, `ghost`); display text is
derived from the asset when linked (`renderElementText`).

### Routing

`defaultRouter: manhattan` (step 8, padding 16, groups excluded as obstacles) with a `rounded` connector — lines go
around shapes. Risk: cost grows with shape count; if 300-shape diagrams get slow, switch busy diagrams to `rightAngle`.

### Layers (z-order)

`zone 1 · host 2 · links 3 · nodes 4`, plus `+0.05` per nesting level so nested zones draw above their parent.
JointJS raises z while dragging in embedding mode; the engine normalises it on pointer-up. Ghost (removed) links sit
at 2.5, under live links.

### Overlays

All visual states are **CSS classes added by `highlighters.addClass`** — the model is never changed:

| Class                                           | Meaning                                                 |
| ----------------------------------------------- | ------------------------------------------------------- |
| `adp-mark-added` / `-modified` / `-removed`     | change marks (green / amber dashed / red dashed, faded) |
| `adp-privacy` (on the paper) + `adp-dc-<class>` | privacy view colours by primary data class              |
| `adp-unlinked`                                  | small amber dot: node not linked to an asset            |

CSS overrides SVG presentation attributes, so overlays need no attribute changes. `OVERLAY_CSS` is injected into the
page once.

### Theming

The engine draws **no hard-coded colours**. Every colour is a `--diagram-*` CSS variable (full list and fallback values
in `DIAGRAM_TOKENS`, `theme.ts`). The app sets them from its role tokens (`apps/web/src/app/global.css`).

- Shape colours are CSS rules, not JointJS attrs. Base rules use `:where()` (zero specificity), so change marks and
  the privacy view always win.
- Things CSS can't reach (paper grid, selection outline, connect/resize handles) read the variables once with
  `readTokens()` when the engine starts. Changing them later needs a new engine; shape colours update live.
- Unset variables fall back to the defaults in `DIAGRAM_TOKENS`, so the engine also works outside this app.

### Export

`exportSVG` clones the paper SVG, removes pan/zoom transform, tools, grid and the "not linked" dot, sets the viewBox
to the content bounds + 24 px and adds a background (`--diagram-export-bg`). An exported file has no page around it,
so: the stylesheet is written with **resolved values** (no `var()`), and each shape part also gets its computed
colours as plain SVG attributes (`bakeStyles`), so viewers with weak CSS support (Office, Inkscape) draw it right. `exportPNG` draws that SVG on a
canvas. Fonts in exported files fall back to system fonts if Inter is not installed on the viewer's machine.

---

## JointJS+ features we do not have (open-source rule)

| JointJS+                   | Here                                                               |
| -------------------------- | ------------------------------------------------------------------ |
| CommandManager (undo)      | app keeps document snapshots                                       |
| FreeTransform              | fixed-size cards; groups use `ResizeTool` (`elementTools.Control`) |
| Selection (multi)          | not built — single selection                                       |
| Export plugin              | own `exportSVG` / `exportPNG`                                      |
| Stencil / Inspector / Halo | app-side React palette, inspector and element tools                |

## Notes

- JointJS types are split across `node_modules/@joint/core/types/*.d.ts` (`dia`, `highlighters`, `elementTools`,
  `linkTools`, `routers`…) — check them instead of guessing API names.
- MPL-2.0 is file-level copyleft: using `@joint/core` unchanged is fine in closed-source software; only modified
  JointJS source files would have to be published.
- No unit tests here (DOM-heavy). The engine is covered by browser runs of the editor; Playwright tests are planned.
