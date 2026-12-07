# @adp/web

The Next.js 16 front end: diagram list, diagram editor (all review modes), import screens and the asset inventory.
Data is stored in the browser for now, behind a repository interface that the API client will replace.

```bash
pnpm dev        # http://localhost:3000/diagrams
pnpm nx test @adp/web
pnpm nx lint @adp/web     # run lint this way or from apps/web — not `pnpm exec eslint apps/web` from the root
```

---

## Routes

| Route               | File                                             | What it is                                                           |
| ------------------- | ------------------------------------------------ | -------------------------------------------------------------------- |
| `/`                 | `app/page.tsx`                                   | redirects to `/diagrams`                                             |
| `/diagrams`         | `app/diagrams/page.tsx`                          | list with status chips, search, New diagram, Import, Reset demo data |
| `/diagrams/[id]`    | `app/diagrams/[id]/page.tsx` → `EditorLoader`    | the editor (client-only)                                             |
| `/diagrams/import`  | `app/diagrams/import/page.tsx` → `DiagramImport` | draw.io / Visio import with review list and preview                  |
| `/inventory`        | `app/inventory/page.tsx`                         | read-only asset list (search, type filter)                           |
| `/inventory/import` | `app/inventory/import/page.tsx` → `AssetImport`  | Excel / CSV import: map → check → import                             |
| `/changes`          | `components/changes/ChangesPage`                 | task inbox: waiting for me (same policy as the API), mine, others    |
| `/admin`            | `components/admin/AdminPage`                     | Users, Locations tree, Leave cover, Audit log (admins)                |
| `/account`          | `components/account/AccountPage`                 | my locations, change password, my leave cover                       |
| `/sign-in`, `/set-password`, `/forgot-password` | `components/auth/*`  | public pages (API mode); invite and reset links land on set-password |

Editor and import screens use the diagram engine (needs the DOM), so they are loaded with
`next/dynamic(..., { ssr: false })` from `EditorLoader.tsx` and `import/loaders.tsx`. Route files stay server
components and only render the loader.

Icons: `app/favicon.ico` (16/32/48, 16 px hand-tuned) and `app/apple-icon.png` — Next adds the `<link>` tags.

---

## Source layout

```
src/
├─ app/                     routes, global.css (tokens + ui-* primitives), layout.tsx (fonts, header, tooltip provider)
├─ components/
│  ├─ AppHeader.tsx         navy header, nav, demo user switcher
│  ├─ Logo.tsx              LogoMark (icon) + Logo (icon + wordmark, tone dark/light)
│  ├─ Icon.tsx              UI icons + ShapeIcon
│  ├─ StatusChip.tsx        Live / Editing / Pending / Returned chip
│  ├─ ui/                   UI kit on Base UI: Menu, Tabs, Dialog, Tooltip (the only place that imports @base-ui/react)
│  ├─ editor/               the diagram editor (see "Editor" below)
│  │  ├─ hooks/             state and logic: record, view, draft editing, autosave, undo, workflow, canvas sync …
│  │  └─ inspector/         right panel: tabs, properties (diagram / shape / connector / asset), changes, history
│  └─ import/               ImportPage + FileStep (shared shell and upload step), FileDrop, loaders
│     ├─ diagram/           diagrams.net / Visio import: useDiagramImport + file card, stats, review list, preview
│     └─ asset/             Excel / CSV import: useAssetImport + steps, column mapping, data check, rows, done
└─ lib/
   ├─ repo.ts               DiagramRepository (async commands); repo-api.ts (API), repo-local.ts (browser demo)
   ├─ mode.ts               computeMode() — the single source of the editor mode (+ mode.spec.ts)
   ├─ users.ts              demo users, roles, canEdit / canReview
   ├─ session.ts            signed-in demo user (Zustand, persisted)
   └─ browser.ts            useOnline, downloadBlob, isTypingTarget
```

---

## Editor

### Component roles

`Editor.tsx` is a **container** (like an Angular smart component): state lives in hooks (the "services"), markup in
presentational components. It only wires them together.

| Hook (`editor/hooks/`) | Responsibility                                                                               |
| ---------------------- | -------------------------------------------------------------------------------------------- |
| `useDiagramRecord`     | load the record + assets; `show()` a record from a command or a local edit; reload           |
| `useEditorView`        | derived state only: mode, editable, diff, which document the canvas shows, validation errors |
| `useDraftEditing`      | local edits → screen now + autosave; undo/redo; asset attribute edits                        |
| `useAutosave`          | debounced, ordered draft saves; `flush()` before submit; retry when back online              |
| `useUndoHistory`       | document snapshots (max 100)                                                                 |
| `useWorkflow`          | commands: edit, discard, submit, withdraw, approve, return, restore (+ `busy`)               |
| `useVersionDoc`        | loads an old version's document on demand (cached)                                           |
| `useCanvasSync`        | pushes state into the engine, only when `loadKey` changes                                    |
| `useEditorShortcuts`   | Delete, undo, redo, Esc                                                                      |

| Component                                     | Responsibility                                                                                                                                                       |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `EditorTopBar` (+ `SaveStatus`)               | back link, name, status chip, save state; toolbar groups as children                                                                                                 |
| `EditTools` / `ViewTools` / `WorkflowActions` | undo-redo-delete / privacy-compare-export / mode-dependent workflow buttons                                                                                          |
| `Canvas.tsx`                                  | creates the engine **once**; passes callbacks through a ref; handles drag-and-drop from the palette                                                                  |
| `CanvasOverlays.tsx`                          | empty-canvas hint, change legend, privacy legend, zoom controls                                                                                                      |
| `Palette.tsx`                                 | Shapes and Assets tabs; drag or click to add (click = keyboard-accessible)                                                                                           |
| `inspector/`                                  | `Inspector` (tabs) → `PropertiesPanel` (`DiagramProps`, `ShapeProps` → `AssetCard` / `AssetLinker`, `ConnectorProps`), `ChangesPanel`, `HistoryPanel`; `CommitInput` |
| `ModeBanner.tsx`                              | one line saying the mode and why (plus offline banner); `ErrorBanner`                                                                                                |
| `Dialogs.tsx`                                 | Submit (blocked by validation errors or no changes) and Return (comment required)                                                                                    |

Each component has its own CSS module next to it (the `inspector/` folder shares one).

### Data flow

```
repo.get(id) ─▶ record ─▶ computeMode(record, user, ui) ─▶ mode
                         │                                        │
                         ├─ diff(live, draft) ─▶ marks, Changes  │
                         └─ shownDoc (live | draft | merged | old version)
                                        │
                     engine.load(shownDoc) only when loadKey changes
                     (mode, version view, live version, CR status, lock owner, reload counter)

engine.onChange(doc) ─▶ push previous doc to undo stack ─▶ changeDraft() ─▶ screen now, autosave in 800 ms
button (Edit, Submit, Approve …) ─▶ run(repo.command) ─▶ server checks the rules ─▶ show the returned record
                                    on a rule error: show the message, reload the record
```

- **Why `loadKey`:** in edit mode the engine is the source of truth while the user works. Reloading on every
  `onChange` would reset selection and tools. Undo/redo call `engine.load()` directly.
- **Undo/redo:** whole-document snapshots (max 100), identical snapshots skipped. Asset attribute edits are not in
  undo (they save straight into `draft.assetEdits`).
- **Inspector inputs** commit on blur/Enter (`CommitInput`) — avoids cursor jumps from the engine's 250 ms debounce and
  gives one undo step per edit.

### Shortcuts

Delete/Backspace delete · Ctrl/⌘+Z undo · Ctrl/⌘+Shift+Z or Ctrl+Y redo · Esc clear selection (ignored while typing
in a field).

---

## Repository (`lib/repo.ts`)

See [Data: API or browser demo](#data-api-or-browser-demo) for the interface and the two implementations.

Browser demo storage keys: `adp.diagrams.v2` (ids are the same UUIDs as the API seed), `adp.assets.v2`, `adp.session`.

Demo data (`DEMO_USERS` / `DEMO_DIAGRAMS` in `@adp/diagram-model`, used by the DB seed and the browser demo):
Network_Overview_APAC (v1–v3, CR-0001 pending), Sydney_DC_Core (locked by Farhana), Manila_App_Tier (v1).
Demo users: Akib & Farhana (editors), Nadia (reviewer), Imran (approver), Sam (viewer), Admin.

---

## Import screens

- **DiagramImport:** file → page picker → stats (found, mapped, to review, connections, linked) → warnings → preview
  (`DiagramPreview`, read-only engine; open review items marked amber via `idMap`) + review list (type, asset with
  match reason, Import/Skip, "Looks right") → **Save as draft diagram** (`repo.create({ name, doc, folder, location })`).
- **AssetImport:** 3 steps — upload (template download, sample) → column mapping (matched / suggested / not imported,
  custom property key) + data check (ready / warnings / errors, grouped issues, issue CSV, row filters, first 300 rows)
  → import valid rows (`repo.saveAssets(applyAssetImport(...))`, browser demo only).
- Only editors and admins can import. Samples: `public/samples/network-apac.drawio`, `public/samples/assets-apac.xlsx`.

Logic lives in `@adp/diagram-import`; these components only hold UI state.

---

## Conventions

- **Imports** (ESLint-enforced, `--fix` sorts them): `@adp/*` libraries, `@/*` for anything in `src` outside the
  current folder, `./x` for the same folder only; `../` is an error. Groups: packages → `@adp/*` → `@/*` → `./`.
  The alias is in `tsconfig.json` and `jest.config.cts` (`moduleNameMapper`) — keep both in sync.
- **Styling:** see [Styling and the UI kit](#styling-and-the-ui-kit). Fonts are self-hosted
  (`@fontsource-variable/inter`, `space-grotesk`).
- **Formatting:** Prettier, 120 columns.
- **Copy:** simple, plain English in all UI text.

## Styling and the UI kit

The current look is **not the final design**. The setup below lets us swap in the final design by changing one file.

### Tokens: two layers (`app/global.css`)

| Layer   | Example                                                                  | Who uses it           |
| ------- | ------------------------------------------------------------------------ | --------------------- |
| Palette | `--blue-600: #2f6fe4`                                                    | only `global.css`     |
| Roles   | `--color-primary: var(--blue-600)`, `--color-surface`, `--color-text-2`… | every CSS module      |
| Diagram | `--diagram-node-border: var(--color-border-strong)`                      | `@adp/diagram-engine` |

Rules:

- Components use **role tokens only**. No hex, `rgb()` or palette names in CSS modules or TSX.
- A new colour need = a new role (named by purpose, e.g. `--color-pending-border`), mapped to the palette.
- Other tokens: `--radius-sm/--radius/--radius-lg`, `--shadow-sm/-lg/-up`, `--focus-ring`, `--z-header/-popup/-dialog/-tooltip`.
- The logo uses `--color-brand-from/-to` and `--color-on-brand` (set through `style`, as SVG attributes can't read
  CSS variables).

### UI kit (`components/ui`, on Base UI)

[Base UI](https://base-ui.com) (`@base-ui/react`, MIT) gives behaviour and accessibility; it ships no styles. Our
wrappers give the look, with role tokens only. Feature code imports from `@/components/ui`; ESLint blocks
`@base-ui/react` anywhere else.

| Wrapper                                   | Used for                         | Free behaviour                                                       |
| ----------------------------------------- | -------------------------------- | -------------------------------------------------------------------- |
| `Menu`, `MenuItem`, `MenuSeparator`       | Export menu                      | arrow keys, type-ahead, Esc / outside click closes, focus returns    |
| `Tabs`, `TabList`, `Tab`, `TabPanel`      | Palette and Inspector tabs       | arrow keys, tab ↔ panel linked for screen readers                   |
| `Dialog`, `DialogFooter`, `DialogClose`   | New diagram, Submit, Return      | focus trap, Esc, scroll lock, focus goes back to the opener          |
| `Tooltip` (+ `TooltipProvider` in layout) | icon buttons (undo, redo, zoom…) | hover + keyboard focus, shared delay; also works on disabled buttons |

Styling Base UI parts: target its state attributes in the CSS module (`[data-highlighted]`, `[data-active]`,
`[data-popup-open]`, `[data-starting-style]`/`[data-ending-style]` for enter/exit animation) and its CSS variables
(`--transform-origin`, `--active-tab-left/-width`). Popups are portalled to `<body>`; `.app-root { isolation: isolate }`
keeps app z-indexes from covering them.

Gotchas:

- Don't use `autoFocus` inside a dialog: it steals focus before Base UI records the opener, so focus can't return.
  The dialog already focuses the first field.
- Icon buttons still need `aria-label`; the tooltip is a visual hint only.
- Text-button hints still use `title` for now (e.g. "You are offline").

### Applying the final design (later)

1. Replace palette values (and add/remove palette steps) in `global.css`.
2. Re-map roles if the design uses colours differently.
3. Adjust `components/ui/*.module.css` and the `ui-*` primitives for shape, spacing and type.
4. Feature screens should need no change. If one does, a role token is missing.

## Data: API or browser demo

`lib/repo.ts` picks the implementation once, at build time:

| `NEXT_PUBLIC_API_URL`       | Repository                    | Data                              |
| --------------------------- | ----------------------------- | --------------------------------- |
| set (`apps/web/.env.local`) | `apiRepo` (`repo-api.ts`)     | PostgreSQL through the NestJS API |
| not set                     | `localRepo` (`repo-local.ts`) | localStorage in this browser      |

Both implement `DiagramRepository` — **commands**, not "save the record": `startEdit`, `saveDraft`, `discardDraft`,
`submit`, `withdraw`, `approve`, `returnChange`, `restore`, admin `forceUnlock`, `move`, `remove`, plus `list`, `get`,
`versionDoc`, `restoreCheck`, `refs`/`links` (diagram links), `locations`, `create`, `assets(include)`. Both apply
location scope (out of scope = not found).
Each returns the new `DiagramRecord` (types in `@adp/diagram-model` `api.ts`); errors are `RepoError` with the API's
`code` and a user-readable `message`.

- **Who is the user:** API mode — a session cookie (`credentials: 'include'`); `lib/http.ts` adds the `x-adp-client`
  CSRF header and turns a 401 into "signed out", and `AuthGate` sends the user to `/sign-in?next=…`. The current
  user (role, grants, leave cover, settings) comes from `/auth/me` (`lib/session.ts`). Browser demo — the user picker
  in the header; demo users have the same grants as the API seed.
- **What the user may do:** screens ask the shared policy (`can()`, `reviewRightsFor()` in `lib/mode.ts`), never the
  role directly. The server decides; the UI only hides what would be refused.
- **Autosave** (`components/editor/useAutosave.ts`): edits show at once; the draft is sent 800 ms after the last edit,
  one request at a time, latest wins. Network errors retry when the connection is back; rule errors (lost the lock)
  show a message and reload the record. Submit flushes first. Closing the tab with unsaved edits asks first.
- **Old versions** are loaded on demand (`versionDoc`); the record lists versions without their documents.
- **Not on the server yet:** asset import (page says so in API mode), demo reset (use `pnpm db:seed`).
