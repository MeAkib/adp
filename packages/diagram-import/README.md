# @adp/diagram-import

Turns external files into our data:

| Input                                      | Output                             | Used by                       |
| ------------------------------------------ | ---------------------------------- | ----------------------------- |
| diagrams.net / draw.io (`.drawio`, `.xml`) | `ImportedDiagram` → `DiagramDoc`   | Diagrams → Import             |
| Microsoft Visio (`.vsdx`)                  | `ImportedDiagram` → `DiagramDoc`   | Diagrams → Import             |
| Excel (`.xlsx`), CSV                       | `Sheet` → checked rows → `Asset[]` | Inventory → Import from Excel |

- **Pure TypeScript, no DOM.** Uses `fflate` (unzip, inflate) and `fast-xml-parser` only — both MIT. The same code can
  run in the browser (today) and in the API (later).
- No Excel library: `.xlsx` and `.vsdx` are both zip packages of XML, so two small libraries cover all formats.
- Depends on `@adp/diagram-model` for types, `newId()` and validation rules.

```ts
import { parseDrawio, parseVsdx, matchAssets, defaultDecisions, buildDoc } from '@adp/diagram-import';
```

---

## Diagram import

### Pipeline

```
file ──parseDrawio / parseVsdx──▶ ImportedDiagram { pages[] }
page ──matchAssets──▶ Map<sourceId, AssetMatch>
     ──defaultDecisions──▶ Record<sourceId, { action, type, assetId }>   ← user edits these in the review list
     ──buildDoc──▶ { doc: DiagramDoc, idMap, shapeCount, connectorCount, skippedConnectors }
```

```ts
const diagram = parseDrawio(await file.text()); // or parseVsdx(new Uint8Array(await file.arrayBuffer()))
const page = diagram.pages[0];
const matches = matchAssets(page.shapes, inventory);
const decisions = defaultDecisions(page, matches, inventory);
decisions['nas-1'] = { ...decisions['nas-1'], type: 'storage' }; // user choice
const { doc, skippedConnectors } = buildDoc(page, decisions);
```

### Intermediate model — `lib/types.ts`

Parsers produce a format-neutral `ImportedPage`, so matching and layout are written once.

```ts
interface ImportedPage {
  name: string;
  shapes: ImportedShape[];
  connectors: ImportedConnector[];
  warnings: string[];
}

interface ImportedShape {
  sourceId: string; // id in the source file
  label: string; // plain text (HTML stripped)
  kind: 'shape' | 'container' | 'text' | 'image';
  type: ShapeType; // our best guess
  typeSource: 'stencil' | 'label' | 'default';
  description: string; // for the review list, e.g. 'Stencil cisco.routers.router'
  x: number;
  y: number;
  w: number;
  h: number; // px, absolute (children of groups already resolved)
  parentSourceId: string | null; // group it is nested in (file nesting)
  props: Record<string, string>; // shape data / custom properties
  assetHint: string | null; // asset id found in props
}
interface ImportedConnector {
  sourceId: string;
  from: string;
  to: string;
  label: string;
  dashed: boolean;
}
```

`ImportError` is thrown for files we cannot read at all, with a message meant for the user.

**Never drop data silently:** anything skipped (loose lines, missing page files) is added to `page.warnings` and
shown in the UI.

### draw.io — `parseDrawio(xml)` (`lib/drawio.ts`)

Accepted:

- `<mxfile><diagram><mxGraphModel>…` — plain (current diagrams.net default)
- `<mxfile><diagram>base64(deflateRaw(encodeURIComponent(xml)))</diagram>` — compressed (older files)
- `<mxGraphModel>…` — plain XML export
- multiple pages (one `ImportedPage` each)

How the model is read:

| draw.io                                                                                                 | Becomes                                                          |
| ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| cell `id="0"` (root), its children (layers)                                                             | ignored                                                          |
| `vertex="1"` with geometry                                                                              | shape; child geometry is relative to its parent → made absolute  |
| `<UserObject>` / `<object>` wrapper                                                                     | label from `label`, other attributes → `props` (e.g. `assetId`)  |
| style `group`                                                                                           | invisible group: dropped, children kept                          |
| style `swimlane`, `container=1`, AWS `grIcon` / `*.group*`, or a non-stencil parent with child vertices | container                                                        |
| plain box (no stencil) that fully contains other shapes                                                 | container — this is how most people draw zones                   |
| style `text`                                                                                            | `kind: 'text'` (skipped by default)                              |
| style `image` / `shape=image`                                                                           | `kind: 'image'` (needs review)                                   |
| `edge="1"` with `source` and `target` shapes                                                            | connector; label from `value` or a child `edgeLabel`; `dashed=1` |
| edge with a loose end                                                                                   | skipped + warning (our model has no free line ends)              |
| HTML labels                                                                                             | tags removed, `<br>` → space, entities decoded                   |

### Visio — `parseVsdx(bytes)` (`lib/vsdx.ts`)

A `.vsdx` is a zip (Open Packaging Conventions):

| Part                                             | Used for                                                                                                |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `visio/pages/pages.xml` + `_rels/pages.xml.rels` | page list, names, `PageHeight` (y flip); background pages skipped                                       |
| `visio/pages/pageN.xml`                          | `<Shapes>` and `<Connects>`                                                                             |
| `visio/masters/masters.xml` + `masterN.xml`      | master (stencil) names, and defaults instances inherit: text, size, shape data, `User.msvStructureType` |

How shapes are read:

- Units are inches with **Y up**. `px = inches × 96`; `y = (pageHeight − top) × 96`.
- Position from `PinX/PinY − LocPinX/LocPinY`; children of a group use the group's local coordinates.
- **Group without a master** → container (zone/host). **Group with a master** → one icon made of parts (parts become
  aliases, so connectors glued to a part attach to the icon).
- `User.msvStructureType = "Container"` (Visio containers) → container; membership is worked out by geometry.
- **Text box** = no master, has text, `LinePattern = 0` and `FillPattern = 0`.
- **Connectors** = 1-D shapes (`BeginX` cell, "connector" master, or used in `<Connects>`). Ends come from
  `<Connect FromCell="BeginX|EndX" ToSheet=…>`. Text → label, `LinePattern > 1` → dashed. Not glued at both ends →
  skipped + warning.
- Shape data (`Section N="Property"`) → `props`.
- Old binary `.vsd` is not supported (message asks to save as `.vsdx`).

### Type detection — `lib/detect.ts`

`detectType(stencil, label) → { type, source }`:

1. **Stencil / master name** (trusted, `source: 'stencil'`). The **last segment is checked first**:
   `mxgraph.cisco.storage.cloud` is a cloud, not storage. AWS icons use `resIcon` / `prIcon` / `grIcon`.
2. **Label** (`source: 'label'`) — a guess, shown as "(guessed)".
3. Otherwise `server` with `source: 'default'` — flagged for review.

Words are tokenised on any non-alphanumeric character, with plurals (`routers` → `router`), trailing digits
(`cylinder3` → `cylinder`) and joined pairs (`load_balancer`, `virtualmachine`) added. Rules are checked in order, so
specific words win (`database server` → database). The table covers network gear, compute, data, users/clients, cloud
and common AWS/Azure services (EC2, RDS, S3, Lambda, ALB, Cosmos DB, …). Containers become `host` when they look
like a server/VM, else `zone`.

`assetHintFrom(props)` reads an asset id from shape-data keys `Asset ID`, `asset_id`, `AssetTag`, `CI ID`,
`CMDB ID` (case, spaces, `_` and `-` ignored).

### Asset matching — `matchAssets(shapes, assets)`

In this order; **each asset is used at most once per diagram** (a shape stores `assetId`, duplicates would be
ambiguous):

| Reason        | Rule                                                             |
| ------------- | ---------------------------------------------------------------- |
| `shape-data`  | `assetHint` equals an asset id (case-insensitive)                |
| `id-in-label` | a word in the label equals an asset id — e.g. "Web VM VM-WEB-01" |
| `name`        | label equals an asset name, and that name is unique              |

Text shapes are never matched. The UI shows the reason next to each match, because label matches can be wrong — e.g.
"HR DB (replica of DB-HR-01)" links to the real `DB-HR-01` and should be unlinked.

### Decisions and review

- `defaultDecisions(page, matches, assets)`: text → `skip`, everything else → `import`; type = the matched asset's type
  (more reliable than the drawing) or the detected type.
- `needsReview(shape, matched)`: text, images, and shapes whose type was only guessed and that matched no asset.

### Building the document — `buildDoc(page, decisions)`

Redraws the page in **our** style, not a copy of the source layout:

1. Keep shapes with `action: 'import'`.
2. **Parent** = nearest kept container in the file that may hold the shape; otherwise **geometry**: the smallest kept
   container whose box fully contains the shape. Nesting rules: host › nodes; zone › anything (zones can nest).
3. **Scale**: node cards are a fixed 168×60, usually bigger than source icons. The layout is scaled by the smallest
   factor (1–4) at which no two cards overlap — for each pair, centres must be a card width apart horizontally **or**
   a card height apart vertically.
4. Groups grow (deepest first) to fit their children with padding (48 top for the title, 24 elsewhere).
5. Shift to a 40 px margin, snap positions (and group sizes) to the 8 px grid.
6. New UUID v7 ids for everything; `idMap` maps source ids to new ids (used to highlight review items in the preview).
7. Connectors whose ends were skipped are dropped and counted in `skippedConnectors`.

The result passes `validateDoc` with no errors (checked in tests and on all real sample files).

**Trade-off:** one tight pair of icons sets the scale for the whole page, so dense diagrams spread out. Nothing
overlaps, but the user may want to tidy up. A local "push apart" pass would fix this later.

---

## Asset import

### Reading sheets — `lib/sheet.ts`

| Function                    | Notes                                                                                                                                                                                                                                                |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `readXlsx(bytes) → Sheet[]` | workbook → sheets via rels; shared strings, inline strings, booleans, numbers; gaps kept by cell reference. Reads the **values Excel saved**: formulas give their last result, **dates arrive as Excel serial numbers**. Old `.xls` → `ImportError`. |
| `readCsv(text) → Sheet[]`   | RFC 4180 quotes (`""` escapes, commas/newlines in quotes), BOM removed, `,` or `;` separator (auto-detected from the header row)                                                                                                                     |

`Sheet = { name, rows: string[][] }` — trailing empty rows removed, cells trimmed.

### Mapping columns — `autoMapColumns(headers, sampleRow?)`

Each column gets a `TargetField`: `id`, `name`, `type`, `location` (all required), `dataClasses`, `attr` (custom
property with `attrKey`) or `skip`.

| Status      | Rule                      | Examples                                                                                                                           |
| ----------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `matched`   | exact alias               | `Asset ID`, `Name`, `Type`, `Location`/`Site`, `Data classes`; attributes `OS`, `IP`, `Owner`, `Vendor`/`Make`, `Model`, `Serial`… |
| `suggested` | close word, needs a check | `Hostname` → name, `Category` → type, `Sensitivity` → data classes, `Tag Number` → id                                              |
| `skip`      | unknown column            | `Rack`, `Notes` (user can switch to "Custom property")                                                                             |

`missingFields(mapping)` lists required fields with no column; the UI blocks the check until they are mapped.

### Checking rows — `checkAssetRows(dataRows, mapping, inventory, firstRowNumber = 2)`

Every row is matched to the inventory **by asset id** and gets a status:

| Status      | When                                                            |
| ----------- | --------------------------------------------------------------- |
| `new`       | id not in the inventory                                         |
| `update`    | id exists and at least one field differs (`changes` lists them) |
| `unchanged` | id exists, nothing differs                                      |
| `error`     | row cannot be imported                                          |

| Errors (row skipped)                                                                                    | Warnings (row imported)                                          |
| ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| missing asset id · duplicate id in the file · missing name · missing or unknown type · missing location | new location not in the inventory · unknown data class (ignored) |

Rules: **empty cells never clear existing values**; types accept synonyms (`Physical server` → server,
`Virtual machine`/`VM` → vm, `DB` → database …); data classes accept `,` `;` `/` `|` separators and synonyms
(`PII` → personal, `PCI` → financial, `PHI` → health, `secret` → confidential, `none`/`public` → none).

Result: `{ rows: RowResult[], counts: { new, update, unchanged, error, warning }, issues: IssueGroup[] }` — issues are
grouped by message (row-specific values removed) and sorted errors first.

### Other helpers

| Function                                         | Description                                                        |
| ------------------------------------------------ | ------------------------------------------------------------------ |
| `applyAssetImport(inventory, check)`             | new inventory: `new` and `update` rows applied, error rows skipped |
| `parseAssetType(text)`, `parseDataClasses(text)` | the parsers used by the check                                      |
| `assetTemplateCsv()`                             | template with headers and 2 example rows (passes its own check)    |
| `issuesCsv(check)`                               | "Download issue list" CSV: row, asset id, level, message           |
| `FIELD_LABEL`, `REQUIRED_FIELDS`                 | labels for the mapping UI                                          |

---

## Tests and fixtures

```bash
pnpm nx test diagram-import
```

22 tests in `src/lib/*.spec.ts`: type detection, draw.io (plain, compressed, nesting, edge labels, loose ends,
errors), Visio (connectors, master inheritance, groups, shape data + Y flip, non-zip error), matching and layout
(no overlaps, valid result), CSV/XLSX reading, column mapping, row checks, apply, template.

`src/fixtures/` holds **real third-party files**, kept byte-for-byte (licences in its README): 3 from
jgraph/drawio-diagrams (Apache-2.0) and 3 from dave-howard/vsdx (BSD-3-Clause). They are excluded from Prettier.
Manual demo files with expected results: `samples/import-demo-files/` at the repo root.

## Extending

- **New stencil words:** add to `RULES` in `lib/detect.ts` and a case to the `detectType` test. Avoid generic words
  that appear in style strings (`container` was removed for that reason).
- **New format:** write a parser that returns `ImportedDiagram`; matching, review and layout work unchanged.
- **A client file breaks the parser:** add it (or a trimmed copy) to `src/fixtures/` with a test before fixing.
- **Moving import to the server:** the package already runs in Node; only the file reading in the web app changes.
