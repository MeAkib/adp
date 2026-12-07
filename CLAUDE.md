# Architecture Diagramming Platform (adp)

Web app to draw architecture diagrams linked to an asset inventory, with change approval (client: B&G Aus).
Technical overview: `docs/technical-overview.md`; each package has a detailed README (API, internals, rules).
Full product context, BRD summary, decisions and status live in the claude.ai Project doc
`claude/project-context.md` ("Architecture Diagraming Platform" project). Keep this file about the code.

## Hard rules

- **Open-source dependencies only.** No paid libraries (no JointJS+, GoJS, yFiles). Check the licence before adding a package.
- **Only `packages/diagram-engine` imports `@joint/core`.** The web app talks to the `DiagramEngine` interface (`packages/diagram-engine/src/lib/types.ts`).
- **We own the saved format**: `DiagramDoc` in `packages/diagram-model/src/lib/schema.ts` (Zod, `schemaVersion: 1`). Changing it needs a schema version bump + migration.
- **Shapes store `assetId` only.** Asset names, data classes and attributes are looked up at render time.
- **Overlays are never saved.** Change marks, privacy colours, "not linked" dot = CSS classes via highlighters (`theme.ts`).
- **One diff.** Anything that shows "what changed" uses `diff()` / `mergeForReview()` from `@adp/diagram-model`.
- **IDs** come from `newId()` (UUID v7). Never use engine-generated ids.
- **Editor mode** is decided only by `computeMode()` in `apps/web/src/lib/mode.ts` (keep it pure and tested).
- No editing while a change is pending; one editor holds the lock.
- **Access = role × location scope**, decided by the shared policy in `packages/diagram-model/src/lib/access.ts`
  (`can()`, `inScope()`, `reviewRights[WithCover]()`). The API enforces it; the web uses the same functions only to show
  or hide buttons; the browser demo enforces them locally. Never write a role or scope check by hand.
- **Every query that reads diagrams, assets, changes or audit rows is scoped** (`inScopeSql(user.scope, locations.path)`
  in SQL for lists; `DiagramsQuery.visible()` for one row). Outside scope = 404 `not_found`, never 403.

## Layout

```
apps/web                  Next.js 16 App Router, React 19
  src/app/diagrams/       list page, [id] editor route (client-only via EditorLoader, ssr:false)
  src/components/editor/  Editor = container only; hooks/ (record, view, draft editing, autosave, undo, workflow, canvas
                          sync, shortcuts); inspector/ (one file per panel); TopBar, toolbar groups, Canvas, overlays, Palette
  src/components/import/  ImportPage + FileStep (shared); diagram/ (/diagrams/import) and asset/ (/inventory/import), each a
                          use*Import hook + small view components
  src/app/inventory/      read-only asset list + Excel/CSV import
  src/app/sign-in, set-password, forgot-password, account, admin, changes   auth pages, my account, admin, task inbox
  src/components/         AuthGate (redirects to /sign-in in API mode), AppHeader (user menu / demo user picker),
                          admin/ (Users, Locations, Leave cover, Audit tabs), auth/, account/, changes/, locations/
                          (useLocations store, LocationSelect/Checklist), diagrams/ (NewDiagramDialog)
  src/lib/                repo.ts (DiagramRepository: async commands), repo-api.ts (→ API), repo-local.ts +
                          repo-local-store.ts (browser demo, same rules), http.ts (fetch: cookie, x-adp-client, errors),
                          session.ts (API session or demo user), users.ts (User, directory of names), auth-api.ts,
                          admin-api.ts, repo-error.ts, mode.ts
  src/components/editor/hooks/useAutosave.ts  debounced, ordered draft autosave (flush before submit)
  public/samples/         network-apac.drawio, assets-apac.xlsx (demo files for the import screens)
apps/api                  NestJS 11 on Fastify adapter, port 3333
  src/config/             env.ts — Zod-validated env, injected with @Inject(ENV); parseEnv() for tests
  src/app/setup.ts        createApp() (cookie plugin, CORS) shared by main.ts and the HTTP tests
  src/db/                 schema.ts, db.module.ts, db.tokens.ts, seed.ts, migrate.ts (MIGRATE_ON_START), first-admin.ts
                          + create-admin.ts (`pnpm admin:create`; Docker: BOOTSTRAP_ADMIN_EMAIL)
  src/auth/               sessions (httpOnly cookie, SHA-256 in DB), Argon2id (@node-rs/argon2), lockout, invite/reset
                          links, AuthGuard (session cookie; AUTH_MODE=dev also accepts x-user-id), PrincipalService
                          (user + grants + active leave cover, read fresh on every request), @CurrentUser()
  src/access/             scope.ts (inScopeSql), audit.ts (audit row helper)
  src/diagrams/           DiagramsController; DiagramsQuery (scoped reads, refs, links, restore-check);
                          DiagramsService (commands: workflow, two-step, cover, lock take-over, admin unlock/move/delete);
                          DiagramNotifyService (scoped emails after commit)
  src/locations/ users/ delegations/ audit/   location tree, user admin, leave cover, audit log (admins)
  src/assets/             GET /api/assets (in scope; ?include= adds restricted cards from other locations)
  src/mail/               MailService (nodemailer; no SMTP_HOST → log only), templates.ts
  src/testing/harness.ts  integration-test wiring (real PostgreSQL)
  src/common/             apiError(code, message), ZodPipe (validates bodies with @adp/diagram-model schemas)
  drizzle/                generated SQL migrations — commit them, never edit an applied one
packages/diagram-model    schemas, diff, validation, ids, catalog, sample data, api.ts (API contract: DTOs + Zod request
                          bodies), access.ts (shared access policy), demo.ts (DEMO_LOCATIONS tree, DEMO_USERS with
                          grants, DEMO_DIAGRAMS — for the DB seed and the browser demo)
packages/diagram-engine   JointDiagramEngine, shapes.ts (adp.Asset, adp.Container, ResizeTool), theme.ts, icons.ts
packages/diagram-import   parsers: draw.io (.drawio/.xml), Visio (.vsdx), Excel (.xlsx) / CSV; asset matching; buildDoc()
```

Dependency direction: `web → diagram-engine → diagram-model`, `web → diagram-import → diagram-model`.
The model and import packages must stay free of DOM/UI code (the API will reuse them).

## Package manager: pnpm 12

- pnpm only (`packageManager` pins the version; `pnpm-lock.yaml` is the lockfile — never add a `package-lock.json`).
- Settings live in `pnpm-workspace.yaml` (pnpm 11+ reads only registry/auth from `.npmrc`; pnpm 12 rejects unknown keys).
- Add a dependency to the project that imports it: `pnpm add <pkg> --filter @adp/web` (or `api`, `@adp/diagram-model` …).
  pnpm does not hoist: a package that imports something it does not declare fails. Workspace deps use `workspace:*`.
- Install scripts are blocked unless listed in `allowBuilds` (today: nx, @swc/core, esbuild, @parcel/watcher).
  `pnpm install` fails on a new one — check why it needs a script before allowing it.
- New package versions are installed only when at least 1 day old (`minimumReleaseAge` default). Keep it.
- `apps/api/webpack.config.js` marks every package import as external except `@adp/*` (Nx only looked at the root
  `node_modules`, which pnpm does not fill). The API port variable is `API_PORT`, not `PORT` (Nx passes the root `.env`
  to every task, and Next.js would take `PORT`); the web dev/start targets are pinned to port 3000.

## Import rules

- Parsers use only `fflate` + `fast-xml-parser` (no DOMParser, no Excel library) so they run in the browser and in Node.
- Every parser returns `ImportedPage` (shapes in px, absolute positions, `typeSource`, warnings). Never drop data silently:
  anything skipped goes into `warnings` and is shown to the user.
- Type detection: stencil/master name (last segment first) → label → default `server`, flagged for review.
- `buildDoc()` redraws in our style: fixed 168×60 cards, layout scaled just enough to avoid overlaps, containers by file
  nesting or by geometry (box drawn around shapes), new UUID v7 ids. Zones may nest; hosts hold nodes only.
- Asset import matches rows by Asset ID. Error rows are skipped, warning rows import, empty cells never clear values.
- Test against real files in `packages/diagram-import/src/fixtures` (third-party, licences in its README), not only
  hand-made XML. Add a fixture when a customer file breaks the parser.

## Database rules

- PostgreSQL 18 (Docker, `compose.yaml`), Drizzle ORM **0.45.x stable** + drizzle-kit 0.31.x. Use the core query builder
  (`db.select()/insert()/update()`), not the relational `db.query` API (removed in Drizzle v1).
- Schema changes: edit `apps/api/src/db/schema.ts` → `pnpm db:generate --name <what>` → review the SQL → `pnpm db:migrate`.
- JSON columns use `$type<>()` for types only. Validate with the Zod schemas from `@adp/diagram-model` before writing.
- History tables are append-only (`diagram_versions`, `audit_log`). Diagrams and assets are soft-deleted (`deleted_at`).
- Workflow commands run in one transaction that first locks the diagram row (`SELECT … FOR UPDATE`), then checks the
  rules on fresh data, then writes. The partial unique index still guards "one pending change per diagram" (23505 → 409).
- The server owns the workflow: the web app calls commands and shows the returned record. Rules: only the lock holder
  saves/submits/discards; no editing while a change is pending; reviewers/approvers in scope only, never their own
  change; two-step (APPROVAL_STEPS=2): reviewer, then a different approver; leave cover acts "on behalf of".
- Location tree: `locations.path` = ids from the root ("/a/b/c/"); a grant covers its subtree (prefix match). Moving a
  location rewrites the subtree's paths in one UPDATE. Head office = a grant on the root.
- Idle edit locks (no autosave for LOCK_IDLE_MINUTES) can be taken over; the old draft is copied into the audit log.
- Sessions: only `sha256(token)` is stored; role and grants are read on every request, so changes apply at once.
  State-changing requests from the browser must send `x-adp-client` (CSRF guard, with SameSite=Lax cookies).
- `repo-local.ts` repeats the same rules for the browser demo. **The browser-only mode stays (Akib, 17 Nov 2026)**:
  every workflow rule change goes into both `diagrams.service.ts` and `repo-local.ts`.
- Integration tests run against a real PostgreSQL 18: `TEST_DATABASE_URL=… pnpm nx test api` (skipped when unset).
  The api test target sets `NODE_OPTIONS=--experimental-vm-modules` (@fastify/cookie imports the ESM-only `cookie`).
  Nx passes the root `.env` to tests: set every env value a test depends on explicitly.
- Write the audit row in the same transaction as the change.
- `apps/api` uses `moduleResolution: bundler` (webpack bundles it), so it can import `@adp/diagram-model`.

## Commands

```bash
pnpm dev            # web on http://localhost:3000/diagrams
pnpm dev:api        # api on http://localhost:3333/api/health (DB check: /api/health/ready)
pnpm db:up          # PostgreSQL in Docker (needs .env — copy .env.example)
pnpm db:migrate     # apply migrations
pnpm db:seed        # WIPE + load demo data (location tree, users with grants, assets, diagrams)
                    # sign in as admin@example.com / priya@ / akib@ … with password "demo-password"
pnpm mail:up        # Mailpit: catches emails (SMTP :1025, inbox http://localhost:8025)
pnpm admin:create --email x@y --name "Name" [--org "Org"]   # first admin of a new installation
pnpm stack:up       # everything in Docker (db, mailpit, api :3333, web :3000)
pnpm test               # all unit tests
pnpm build | lint | typecheck
pnpm nx test diagram-model
```

Before finishing a change: run test, lint and build for the affected projects (`pnpm nx affected -t test lint build`).

## Conventions

- **Imports in `apps/web`** (enforced by ESLint in `apps/web/eslint.config.mjs`, auto-fixable with `--fix`):
  - `@adp/*` for workspace libraries, `@/*` for anything in `apps/web/src` outside the current folder,
    `./x` only for files in the same folder (siblings, a component's own CSS module). `../` is an error.
  - Order: packages → `@adp/*` → `@/*` → `./`, a blank line between groups, alphabetical inside a group.
  - The alias lives in `apps/web/tsconfig.json` (`"@/*": ["./src/*"]`) and `apps/web/jest.config.cts` (`moduleNameMapper`).
    Keep both in sync if you add an alias.
  - Libraries in `packages/*` keep relative imports — an alias inside a library breaks every project that consumes it.
- **Formatting:** Prettier, `printWidth: 120`, single quotes (`.prettierrc`). Strings, SVG paths and test XML may run
  longer — Prettier never splits them. `apps/api/drizzle/meta` and import fixtures are in `.prettierignore`.
- Run ESLint for the web app from `apps/web` (or via `pnpm nx lint @adp/web`). Running `pnpm exec eslint apps/web`
  from the repo root uses the root config and silently skips the web rules.

- Text inputs in the inspector commit on blur/Enter (`CommitInput`), so one edit = one undo step and no cursor jumps from the engine's 250 ms change debounce.
- Engine → React callbacks go through refs in `Canvas.tsx`; the engine is created once. The canvas reloads only when `loadKey` in `Editor.tsx` changes (mode, version, approval, restore, undo) — not on every user edit.
- CSS: tokens in `apps/web/src/app/global.css` in two layers — palette (`--blue-600`, only used in global.css) → roles (`--color-primary`, `--color-surface`, `--color-text-2`…). Components use **role tokens only** (no hex/rgb in modules or TSX). Diagram colours are `--diagram-*` roles read by the engine (`theme.ts`, `DIAGRAM_TOKENS`); the engine has no hard-coded colours. The current look is NOT the final design.
- UI kit: `apps/web/src/components/ui` wraps Base UI (`@base-ui/react`, MIT) — Menu, Tabs, Dialog, Tooltip. Feature code imports `@/components/ui`; ESLint blocks `@base-ui/react` elsewhere. Style Base UI via its `data-*` state attributes. No `autoFocus` inside dialogs (breaks focus return). Shared primitives still use `ui-*` classes (buttons, chips, inputs).
- Write UI copy in simple, plain English.
- Component size: logic in hooks, markup in small presentational components, one CSS module per component. A screen
  component is a container that wires them. Split a file when it passes ~250 lines or mixes several concerns.
- JointJS types are split across `node_modules/@joint/core/types/*.d.ts` (dia, highlighters, elementTools, linkTools, routers…). Check them instead of guessing APIs.

## Known gaps

Single selection only; undo does not cover asset attribute edits; one role per user (no role per location); restoring a
version does not roll back asset values (the restore dialog says so); asset inventory editing/import is browser-demo
only; no live updates between users (reload); Docker images written but not yet built on a machine with registry access;
manhattan router not yet tested at 300 shapes. Open BA questions: see the "Access, Users, Rollback & Diagram Links" doc.

<!-- nx configuration start-->
<!-- Leave the start & end comments to automatically receive updates. -->

# General Guidelines for working with Nx

- For navigating/exploring the workspace, invoke the `nx-workspace` skill first - it has patterns for querying projects, targets, and dependencies
- When running tasks (for example build, lint, test, e2e, etc.), always prefer running the task through `nx` (i.e. `nx run`, `nx run-many`, `nx affected`) instead of using the underlying tooling directly
- Prefix nx commands with the workspace's package manager (e.g., `pnpm nx build`, `npm exec nx test`) - avoids using globally installed CLI
- You have access to the Nx MCP server and its tools, use them to help the user
- For Nx plugin best practices, check `node_modules/@nx/<plugin>/PLUGIN.md`. Not all plugins have this file - proceed without it if unavailable.
- NEVER guess CLI flags - always check nx_docs or `--help` first when unsure

## Scaffolding & Generators

- For scaffolding tasks (creating apps, libs, project structure, setup), ALWAYS invoke the `nx-generate` skill FIRST before exploring or calling MCP tools

## When to use nx_docs

- USE for: advanced config options, unfamiliar flags, migration guides, plugin configuration, edge cases
- DON'T USE for: basic generator syntax (`nx g @nx/react:app`), standard commands, things you already know
- The `nx-generate` skill handles generator discovery internally - don't call nx_docs just to look up generator syntax

<!-- nx configuration end-->
