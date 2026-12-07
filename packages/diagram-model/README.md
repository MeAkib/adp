# @adp/diagram-model

The **saved diagram format** and the pure logic around it: schema, validation, IDs, diff, asset helpers, shape
catalog and sample data.

- No DOM, no React, no engine. Runs in the browser, in Node (API) and in tests.
- One dependency: `zod`.
- Used by `apps/web`, `@adp/diagram-engine`, `@adp/diagram-import` and `apps/api`.

```ts
import { parseDiagramDoc, validateDoc, diff, newId } from '@adp/diagram-model';
```

---

## Why it exists

The diagram engine (JointJS today) has its own JSON format. If we saved that, changing the engine would mean
migrating every stored diagram. Instead we save **our own small document** and the engine only renders it.
Everything that reasons about diagrams — validation, "what changed", approval, import — works on this format.

---

## The document

```ts
interface DiagramDoc {
  schemaVersion: 1;
  shapes: Shape[];
  connectors: Connector[];
}

interface Shape {
  id: string; // UUID v7 from newId()
  type: ShapeType; // see SHAPE_TYPES
  x: number;
  y: number; // top-left, px
  w: number;
  h: number; // size, px (> 0)
  label: string; // shown only when not linked to an asset (max 120)
  assetId: string | null; // link to the inventory, e.g. "VM-APP-01"
  parentId: string | null; // container this shape sits in
}

interface Connector {
  id: string;
  sourceId: string; // shape id
  targetId: string; // shape id
  label: string; // max 80
  style: 'solid' | 'dashed';
  vertices: { x: number; y: number }[]; // manual bends
}
```

### Shape types

`SHAPE_TYPES`: `user`, `router`, `firewall`, `switch`, `loadbalancer`, `server`, `vm`, `app`, `database`, `storage`,
`cloud`, `host`, `zone`.

- **Containers** (`CONTAINER_TYPES`): `host` and `zone`. Check with `isContainerType(type)`.
- Nesting rules (enforced by the engine and the importer): a **host** holds nodes only; a **zone** holds anything,
  including other zones.
- `user` and `cloud` are context, not inventory items — they do not need an asset.

### Rules for the format

- The shape stores **only** `assetId`. Asset names, data classes and attributes come from the inventory at render time.
- Overlays (change marks, privacy colours) are **never** stored here.
- Changing the shape of this document means bumping `SCHEMA_VERSION` and writing a migration.

---

## API

### Schema and validation — `lib/schema.ts`

| Export                                               | Description                                                                      |
| ---------------------------------------------------- | -------------------------------------------------------------------------------- |
| `SCHEMA_VERSION`                                     | `1`                                                                              |
| `SHAPE_TYPES`, `ShapeTypeSchema`, `ShapeType`        | allowed shape types                                                              |
| `CONTAINER_TYPES`, `isContainerType(t)`              | group types (`host`, `zone`)                                                     |
| `ShapeSchema`, `ConnectorSchema`, `DiagramDocSchema` | Zod schemas (`label`, `assetId`, `parentId`, `style`, `vertices` have defaults)  |
| `emptyDoc()`                                         | new empty document                                                               |
| `parseDiagramDoc(input: unknown)`                    | validate untrusted JSON (file, storage, API). Throws `ZodError`. Fills defaults. |
| `MAX_SHAPES`                                         | `300` (NFR)                                                                      |
| `validateDoc(doc): DocIssue[]`                       | rules Zod cannot express (see below)                                             |

`validateDoc` returns `{ level: 'error' | 'warning'; message; id? }[]`:

| Level   | Rule                                                                        |
| ------- | --------------------------------------------------------------------------- |
| error   | more than `MAX_SHAPES` shapes                                               |
| error   | duplicate id (shapes and connectors share one id space)                     |
| error   | `parentId` points to a missing shape, or to a shape that is not a container |
| error   | connector points to a missing shape, or starts and ends on the same shape   |
| warning | node shape (not container, `user` or `cloud`) not linked to an asset        |

Errors block "Submit for review" in the editor; warnings are shown in the Checks panel.

```ts
const doc = parseDiagramDoc(JSON.parse(text)); // throws on bad shape
const errors = validateDoc(doc).filter((i) => i.level === 'error');
```

### IDs — `lib/ids.ts`

| Export                    | Description                                                                                                                                   |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `newId(now = Date.now())` | UUID v7 (RFC 9562): 48-bit ms timestamp + random. Sorts by creation time; indexes well in PostgreSQL. Uses Web Crypto (browser and Node 20+). |

Never use engine-generated IDs for saved items.

### Diff — `lib/diff.ts`

One function answers "what changed" for the whole app: canvas marks, Changes list, compare view, submit dialog and
(later) the AI summary.

| Export                                     | Description                                                             |
| ------------------------------------------ | ----------------------------------------------------------------------- |
| `diff(live, draft, opt?) → DiffResult`     | compare two documents                                                   |
| `diffAssets(assets, edits) → Change[]`     | attribute edits in a draft vs the inventory                             |
| `mergeForReview(live, draft) → DiagramDoc` | draft **plus** removed live items, so reviewers can see what disappears |
| `summarize(diff) → string`                 | e.g. `"3 added · 1 changed · 1 removed"`                                |

```ts
interface DiffResult {
  changes: Change[]; // for lists
  marks: Record<string, ChangeKind>; // cell id → 'added' | 'modified' | 'removed' (for the canvas)
  counts: Record<ChangeKind, number>;
}
interface Change {
  kind: 'added' | 'removed' | 'modified';
  target: 'shape' | 'connector' | 'asset';
  id: string; // shape/connector id, or asset id
  title: string; // human-readable
  fields: { field: string; from: string; to: string }[];
}
```

`DiffOptions`:

| Option                 | Default                | Meaning                                                                                 |
| ---------------------- | ---------------------- | --------------------------------------------------------------------------------------- |
| `includeMoves`         | `false`                | count pure position changes as "modified". Off: layout moves are not a business change. |
| `title(shape)`         | label → assetId → type | how shapes are named in `changes` (the web app passes the asset name)                   |
| `assets`, `assetEdits` | —                      | include attribute edits; every shape linked to an edited asset is marked "modified"     |

Details:

- Moves under 1 px are ignored (snap/fit noise).
- Shape fields compared: `type`, `label`, `assetId`, `parentId`, size. Connector fields: ends, `label`, `style`.
- Removed items only exist in `live`; render them with `mergeForReview` and mark them as ghosts.

```ts
const d = diff(live, draft, { assets, assetEdits, title: (s) => assetName(s) ?? s.label });
engine.load(mergeForReview(live, draft), { ghostIds: Object.keys(d.marks).filter((k) => d.marks[k] === 'removed') });
engine.setMarks(d.marks);
```

### Assets — `lib/assets.ts`

| Export                                          | Description                                                                                  |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `Asset`                                         | `{ id, name, type, location, dataClasses, attrs }` — `id` is the business key (`VM-APP-01`)  |
| `DATA_CLASSES`, `DataClass`, `DATA_CLASS_LABEL` | `personal`, `financial`, `health`, `confidential`                                            |
| `primaryDataClass(classes)`                     | the class that colours the privacy view: health › personal › financial › confidential        |
| `AssetEdits`                                    | `Record<assetId, Record<attr, value>>` — attribute edits carried by a draft / change request |
| `applyAssetEdits(asset, edits)`                 | asset with edits applied                                                                     |
| `SAMPLE_ASSETS`                                 | 14 demo assets (Manila DC, Sydney DC)                                                        |

### Catalog — `lib/catalog.ts`

| Export            | Description                                                                              |
| ----------------- | ---------------------------------------------------------------------------------------- |
| `ASSET_SIZE`      | `{ w: 168, h: 60 }` — fixed size of node cards                                           |
| `SHAPE_CATALOG`   | palette entries: `{ type, label, group, w, h }`, groups Network / Compute / Data / Other |
| `shapeInfo(type)` | catalog entry for a type                                                                 |

### Samples — `lib/samples.ts`

Fixed-id documents used by the demo data and the tests:
`SAMPLE_APAC_LIVE` (Network_Overview_APAC v5), `SAMPLE_APAC_DRAFT` + `SAMPLE_APAC_ASSET_EDITS` (change request
CR-0042: add VM-APP-02, move billing traffic, VM-APP-01 → RHEL 9.2), `SAMPLE_SYDNEY_LIVE`.

---

## Tests

```bash
pnpm nx test diagram-model
```

`src/lib/diagram-model.spec.ts` (8 tests): UUID v7 format and order, schema defaults and rejections, reference
checks, samples are valid, the CR-0042 diff (3 added · 1 changed · 1 removed), moves ignored unless asked,
`mergeForReview` keeps removed items.

## Adding to this package

- Keep it free of DOM/UI code and heavy dependencies — the API bundles it.
- New field on `Shape`/`Connector`: add it with a Zod default so old documents still parse; bump `SCHEMA_VERSION` only
  for breaking changes, and add a migration.
- Anything that compares documents goes through `diff()`, not a second implementation.
