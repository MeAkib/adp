# Architecture Diagramming Platform — technical overview

_Last updated: 17 Nov 2026 (access, sign-in, location tree) · Phase 1 (MVP) in progress_

A web app to draw **architecture diagrams linked to an asset inventory**, with a **change-approval workflow**.
Like draw.io, but every shape can point to a real asset (server, VM, database…), and a change goes live only after
review. Client: B&G Aus. Built by Brain Station 23.

Package-level detail lives next to the code:
[`diagram-model`](../packages/diagram-model/README.md) ·
[`diagram-engine`](../packages/diagram-engine/README.md) ·
[`diagram-import`](../packages/diagram-import/README.md) ·
[`web`](../apps/web/README.md)

---

## 1. Stack

| Layer          | Choice                                                     | Notes                                                          |
| -------------- | ---------------------------------------------------------- | -------------------------------------------------------------- |
| Monorepo       | Nx 24, pnpm 12 workspaces                                  | inferred targets (`build`, `test`, `lint`, `typecheck`, `dev`) |
| Front end      | Next.js 16 (App Router, Turbopack), React 19, TypeScript 6 | editor and import screens are client-only                      |
| Diagram engine | `@joint/core` 4.3 (MPL-2.0)                                | wrapped behind our `DiagramEngine` interface                   |
| Validation     | Zod 4                                                      | one schema for the saved document                              |
| Import         | `fflate` (zip/deflate) + `fast-xml-parser`                 | no Excel or DOM library                                        |
| UI kit         | Base UI 1.9 (`@base-ui/react`, MIT) + CSS Modules          | unstyled, accessible parts; wrapped in `components/ui`         |
| Back end       | NestJS 11 on the Fastify adapter                           | workflow commands, sign-in, location scope, admin, mail        |
| Auth           | server sessions (httpOnly cookie), Argon2id (`@node-rs/argon2`) | lockout, invites/reset links; SSO later                   |
| Mail           | nodemailer (MIT-0); Mailpit in development                 | invites, resets, scoped change notifications                   |
| Database       | PostgreSQL 18 (Docker) + Drizzle ORM 0.45                  | migrations `0000_init`, `0001_access_and_locations`            |
| Tests          | Jest 30 (SWC)                                              | 44 unit + 36 API tests on real PostgreSQL 18 (incl. HTTP)      |
| Containers     | Dockerfiles for api + web (Next standalone), compose       | `pnpm stack:up`                                                |
| Style          | Prettier (120 cols, single quotes), ESLint flat config     | import order + `@/` alias enforced in the web app              |

**Rule:** open-source dependencies only (no JointJS+, GoJS, yFiles). Check the licence before adding a package.

---

## 2. Repository layout

```
adp/
├─ apps/
│  ├─ web/                    Next.js app — editor, diagram list, import, inventory
│  └─ api/                    NestJS (Fastify) — config, DB module, health; Drizzle migrations
├─ packages/
│  ├─ diagram-model/          saved format (Zod), diff, validation, ids, catalog, samples
│  ├─ diagram-engine/         DiagramEngine interface + JointJS implementation
│  └─ diagram-import/         draw.io / Visio / Excel / CSV parsers, asset matching, layout
├─ samples/import-demo-files/ demo files for manual import testing (with expected results)
├─ docs/                      this file
└─ compose.yaml               local PostgreSQL 18
```

### Dependency graph

```mermaid
graph LR
  web[apps/web] --> engine[diagram-engine]
  web --> importer[diagram-import]
  web --> model[diagram-model]
  engine --> model
  importer --> model
  api[apps/api] --> model
  engine --> joint["@joint/core"]
  importer --> libs["fflate, fast-xml-parser"]
  model --> zod[zod]
```

`diagram-model` and `diagram-import` have **no DOM code**, so the API can reuse them (validate on save, compute
diffs, import on the server). Only `diagram-engine` touches the browser and JointJS.

---

## 3. Core concepts

| Term                    | Meaning                                                                                                          |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------- |
| **Asset**               | A real IT item in the inventory, e.g. `VM-APP-01`. Has type, location, data classes, attributes (OS, IP, owner). |
| **Shape**               | A box on a diagram. Stores only `assetId` (or a free label when not linked).                                     |
| **Container**           | A group shape: `host` (holds nodes) or `zone` (holds anything, zones can nest).                                  |
| **Connector**           | A line between two shapes, with optional label and solid/dashed style.                                           |
| **DiagramDoc**          | The saved JSON document (`schemaVersion: 1`): shapes + connectors. Our format, not the engine's.                 |
| **Live version**        | The last approved `DiagramDoc` (v1, v2, …). Read-only.                                                           |
| **Draft**               | The editor's working copy + `assetEdits` (attribute changes to assets).                                          |
| **Change request (CR)** | A submitted draft waiting for review. Approve → new live version. Return → back to the author.                   |

### Saved document

```ts
type DiagramDoc = {
  schemaVersion: 1;
  shapes: { id; type; x; y; w; h; label; assetId: string | null; parentId: string | null }[];
  connectors: { id; sourceId; targetId; label; style: 'solid' | 'dashed'; vertices: { x; y }[] }[];
};
```

IDs are UUID v7 (`newId()`), time-ordered and generated by the app, never by the engine.

---

## 4. Main flows

### Edit → review → live

```mermaid
sequenceDiagram
  participant E as Editor (author)
  participant R as Repository
  participant V as Reviewer
  E->>R: Edit → take lock, copy live doc into draft
  loop every change (engine onChange, 250 ms debounce)
    E->>R: save draft (autosave)
  end
  E->>R: Submit → change request "pending", lock released
  V->>R: Approve → draft becomes live v(n+1), assetEdits applied
  V-->>R: or Return (comment) → author gets lock + draft back
```

- **No editing while a change is pending.** The author can withdraw it.
- **One editor at a time** (lock), enforced by the API: every command locks the diagram row
  (`SELECT … FOR UPDATE`) in its transaction, checks the rules, writes, and adds an audit row.
- **Four-eyes:** reviewers/approvers only, never on their own change (admins included).
- The browser-only demo (`repo-local.ts`) repeats the same rules in localStorage.

### Editor modes

The mode is a pure function `computeMode(record, user, ui)` (`apps/web/src/lib/mode.ts`, unit tested):

| Mode            | Who / when                    | Canvas shows                  | Editable                     |
| --------------- | ----------------------------- | ----------------------------- | ---------------------------- |
| `view`          | nobody editing                | live                          | no (Edit button for editors) |
| `edit`          | I hold the lock               | my draft                      | yes                          |
| `returned`      | reviewer sent it back         | my draft + comment            | yes                          |
| `compare`       | toggle while editing          | draft + removed items, marked | no                           |
| `pending-owner` | I submitted                   | draft vs live, marked         | no                           |
| `review`        | reviewer/approver, CR pending | draft vs live, marked         | no (Approve / Return)        |
| `pending-other` | someone else's CR pending     | live                          | no                           |
| `locked`        | someone else is editing       | live                          | no                           |
| `version`       | viewing history               | old version                   | no (Restore as draft)        |

"Offline" is a banner on top of any mode; edits still save locally.

### Import

```mermaid
graph LR
  F[".drawio / .xml / .vsdx"] --> P["parseDrawio / parseVsdx"]
  P --> IP["ImportedPage<br/>(shapes, connectors, warnings)"]
  IP --> M["matchAssets"]
  M --> D["defaultDecisions"]
  D --> UI["Review list<br/>(type, asset, import/skip)"]
  UI --> B["buildDoc"]
  B --> Doc["DiagramDoc → saved as draft"]
  X[".xlsx / .csv"] --> S["readXlsx / readCsv"]
  S --> CM["autoMapColumns → user mapping"]
  CM --> CK["checkAssetRows"]
  CK --> AP["applyAssetImport → inventory"]
```

Imported diagrams are **always drafts** — never live without approval.

---

## 5. Design rules (do not break)

1. **We own the document format.** UI → `DiagramEngine` interface → JointJS. Swapping the engine = one new class.
2. **Shapes store `assetId` only.** Names, data classes and attributes are looked up at render time.
3. **Overlays are computed, never saved.** Change marks, privacy colours, "not linked" dot are CSS classes added by
   highlighters (CSS beats SVG presentation attributes).
4. **Colours are tokens.** Palette → role tokens in `global.css`; components and the diagram engine use roles only.
   The final design should be a change to `global.css` and `components/ui`, not to feature screens.
5. **One diff.** Marks, the Changes list, compare view, the submit dialog (and later the AI summary) all read
   `diff(live, draft)`. They cannot disagree.
6. **Editor mode is a pure function.** No mode logic hidden in components.
7. **Importers never drop data silently.** Anything skipped is a visible warning.
8. **History is append-only** (DB: `diagram_versions`, `audit_log`); lock/status changes are conditional updates.

---

## 5b. Access: users, roles, locations

**Access = role × location scope**, one shared policy (`packages/diagram-model/src/lib/access.ts`) used by the API
(enforces), the web app (shows/hides buttons) and the browser demo (enforces locally).

- **Locations** form a tree (organization › region › site). `locations.path` holds the ids from the root
  ("/a/b/c/"). A user's **grants** (`user_locations`) cover each granted location and everything below it — a prefix
  match, in SQL `path LIKE grant || '%'`. Head office = a grant on the root. Access never flows up or sideways.
- **Roles** (one per user): viewer (view), editor (edit, submit, restore), reviewer (review), approver (review +
  final approval), admin (everything + users, locations, unlock, move, delete, audit). Nobody approves their own change.
- **Four gates per request:** who (session) → where (scope, else 404) → what (role, else 403) → now (workflow, else 409).
  Scope and rules are checked inside the command's transaction on the locked diagram row.
- **Two-step approval** (`APPROVAL_STEPS=2`): stage review → approval; the approver must differ from the reviewer.
- **Leave cover:** a delegation (from, to, period) lets the cover review/approve with the absent person's rights where
  both have scope; rows record "on behalf of".
- **Diagram links:** `link` shapes point to another diagram (always its live version). Out-of-scope targets show as a
  locked card (name and location only). `diagram_links` (rewritten on approval) answers "what links here" and blocks
  deleting a linked diagram. Shared assets from other locations show as restricted cards (no attributes, no edits).
- **Rollback** copies an old version into a draft → review → new version. It does not roll back asset values changed
  by later approvals; `GET …/restore-check` lists them and the restore dialog shows them.
- **Sign-in:** admins create users (invite link, 72 h); no self sign-up, no default passwords (`pnpm admin:create` /
  `BOOTSTRAP_ADMIN_EMAIL` for the first admin). Argon2id, lock 15 min after 5 failures, 30-min idle timeout,
  sessions revocable at once (disable, password change). CSRF: SameSite=Lax cookie + `x-adp-client` header.

Open business questions behind these defaults are tracked in the Claude doc "ADP — Access, Users, Rollback & Diagram
Links"; the design is in "ADP — Proposed Access & Location Design".

---

## 6. State and storage (front end)

| What                                   | Where today                                                        | Later                |
| -------------------------------------- | ------------------------------------------------------------------ | -------------------- |
| Diagrams, drafts, versions, CRs, locks | API + PostgreSQL via `apiRepo` (or `localRepo` browser demo)       | —                    |
| Asset inventory                        | API list in scope (+ restricted cards); import still browser demo  | API editing + import |
| Signed-in user                         | API: session cookie + `/auth/me` in a Zustand store; demo: user picker | SSO (OIDC)       |
| Location tree                          | `useLocations` store (`/locations`)                                | —                    |
| Undo/redo                              | in memory, document snapshots (max 100)                            | —                    |
| Editor canvas state                    | inside the engine; React reloads it only when `loadKey` changes    | —                    |

Pages call `repo.*` commands (`apps/web/src/lib/repo.ts`) and show the record the server returns. The request and
response types live in `@adp/diagram-model` (`api.ts`), shared by the API and the web app.

---

## 7. Database (apps/api)

PostgreSQL 18, Drizzle schema in `apps/api/src/db/schema.ts`, migrations `0000_init` + `0001_access_and_locations`:
`locations` (tree: `parent_id`, `path`), `users` (5 roles, lockout, last sign-in), `user_locations` (grants),
`sessions`, `user_tokens` (invite/reset), `delegations` (leave cover), `assets` (business-key PK, `data_classes`
enum[], `attrs` jsonb), `diagrams` (live version, lock + `lock_seen_at`), `diagram_versions` (append-only snapshots),
`diagram_drafts`, `change_requests` (one pending per diagram; `stage`, reviewed/approved by + on behalf of),
`diagram_links`, `audit_log` (+ `location_id` for scoped views, `on_behalf_of`).

---

## 8. Quality

| Area            | Status                                                                                                                        |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Unit tests      | 44 — model 16 (incl. access policy), import 22, web 6                                                                         |
| Integration     | 36 API tests on real PostgreSQL 18: scope, workflow, two-step, leave cover, links, lock take-over; over HTTP: cookies, CSRF, lockout, invites, branch-admin limits, location moves, audit scope (need `TEST_DATABASE_URL`) |
| Browser         | Playwright runs of sign-in, scope, review inbox, two-step, links, admin users/locations/audit, invite → set password, both modes |
| Real-file tests | importers run on 27 third-party files (jgraph draw.io examples, `vsdx` project test files); 6 kept as fixtures                |
| Static checks   | ESLint (import order, no `../` in web), TypeScript strict, Prettier 120                                                       |
| Manual          | every editor mode and import flow clicked through in Chrome, no console errors                                                |

Commands: `pnpm test`, `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm dev` (web on :3000),
`pnpm dev:api` (:3333), `pnpm db:up` + `pnpm db:migrate`.

---

## 9. Known limits and next steps

**Limits**

- One role per user; read scope = write scope (open BA questions). No live updates between users.
- Single selection only; undo does not cover asset attribute edits; rollback does not restore asset values.
- Docker images not yet built on a machine with registry access.
- `manhattan` routing not yet tested at the 300-shape limit (fallback: `rightAngle`).
- Importers not yet tested on client files; dense imported diagrams spread out; lines with a loose end are skipped.

**Next**

1. BA answers on the access questions; adjust defaults (role per location? read scope?).
2. Assets editing/import on the server (as change requests, scoped).
3. Multi-select, copy/paste, align; SSO (OIDC) when the client confirms its identity provider.
4. Test importers on 2–3 real client files; 300-shape performance test; Playwright e2e.
