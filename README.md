# Architecture Diagramming Platform

Nx monorepo: **Next.js 16** front end, **NestJS 11** API (Fastify, PostgreSQL 18, Drizzle), and shared libraries for
the diagram. Diagrams are linked to an asset inventory; every change is reviewed before it goes live. Access is
**role × location**: locations form a tree (organization › region › site), a user's access covers everything below
their locations, and head office has access on the top location.

The web app runs in two modes with the same screens and rules: **with the API** (real sign-in, PostgreSQL) or as a
**browser-only demo** (localStorage, pick a demo user in the header, no server).

All dependencies are open source. No paid libraries (no JointJS+, GoJS or yFiles).

## Documentation

- [Technical overview](docs/technical-overview.md) — architecture, stack, data model, flows, rules, status
- Packages: [diagram-model](packages/diagram-model/README.md) · [diagram-engine](packages/diagram-engine/README.md) ·
  [diagram-import](packages/diagram-import/README.md) · [web app](apps/web/README.md)

## Run it

Requirements: Node.js 22.12+ (22 or 24 LTS) and **pnpm 12** (the exact version is pinned in `package.json` →
`packageManager`). Install pnpm once: `npm install -g pnpm@latest` (pnpm recommends npm on Windows).

```bash
pnpm install
pnpm dev          # web  → http://localhost:3000/diagrams  (browser-only demo, no server needed)
```

> **Coming from the npm setup?** Delete every `node_modules` folder first (root, `apps/*`, `packages/*`), then
> `pnpm install`. In `.env`, rename `PORT=` to `API_PORT=` (with `PORT`, Nx also moved the web dev server to 3333).

**With the API and database** (diagrams are stored in PostgreSQL; needs Docker Desktop):

```bash
cp .env.example .env                              # first time only (Windows cmd: copy …)
cp apps/web/.env.example apps/web/.env.local      # sets NEXT_PUBLIC_API_URL → the web app uses the API
pnpm db:up && pnpm db:migrate && pnpm db:seed
pnpm dev:api      # api → http://localhost:3333/api/health/ready
pnpm dev          # web → http://localhost:3000/diagrams (restart it after creating .env.local)
```

Sign in at http://localhost:3000 with a demo account (password **`demo-password`** after `pnpm db:seed`):

| Email | Role | Locations (access covers everything below) |
|---|---|---|
| admin@example.com | Admin | B&G Group (head office: everything) |
| priya@example.com | Admin | Australia (branch admin) |
| imran@example.com | Approver | B&G Group |
| nadia@example.com | Reviewer | Asia |
| tom@example.com | Reviewer | Australia |
| akib@example.com | Editor | Manila DC |
| farhana@example.com | Editor | Australia |
| sam@example.com | Viewer | Sydney DC |

**Emails** (invites, password resets, change notifications): `pnpm mail:up` starts Mailpit; open
http://localhost:8025 to read them. Without a mail server (`SMTP_HOST=` empty) emails go to the API log and the admin
screen shows invite links to copy.

**New installation** (no demo data): `pnpm db:migrate`, then `pnpm admin:create --email you@client.com --name "Your Name"
--org "B&G Group"` prints a one-time link to set the first admin's password. There is no default password.

**Everything in Docker** (database, Mailpit, API, web): `pnpm stack:up`, then http://localhost:3000. On the first start
the API creates the admin from `BOOTSTRAP_ADMIN_EMAIL` (default admin@example.com) and prints a set-password link in
its log (`docker compose logs api`); the email also lands in Mailpit.

Without `apps/web/.env.local` the web app runs the browser-only demo (localStorage). Same screens and rules, one-step
approval, and no user admin, sign-in or leave cover (those need the API).

Other commands:

```bash
pnpm test            # unit tests (model, web, api)
pnpm build           # production builds
pnpm lint
pnpm typecheck
pnpm nx graph        # see how the projects depend on each other
```

## Database (PostgreSQL 18 + Drizzle)

The API uses PostgreSQL 18 in Docker and [Drizzle ORM](https://orm.drizzle.team) (Apache-2.0).
Diagrams (list, editor workflow, versions) go through the API when `NEXT_PUBLIC_API_URL` is set; see
[`apps/api/README.md`](apps/api/README.md) for the endpoints.

Requirements: Docker Desktop (running).

```bash
cp .env.example .env      # first time only (Windows cmd: copy .env.example .env)
pnpm db:up             # start PostgreSQL, wait until healthy
pnpm db:migrate        # create / update tables
pnpm dev:api           # check http://localhost:3333/api/health/ready → {"db":"up"}
```

| Command | What it does |
|---|---|
| `pnpm db:up` / `db:down` | start / stop the DB container (data is kept) |
| `pnpm db:migrate` | apply new migrations from `apps/api/drizzle/` |
| `pnpm db:seed` | **wipe all tables** and load the demo location tree, users (with grants), assets and diagrams |
| `pnpm db:generate --name <what>` | after editing `apps/api/src/db/schema.ts`: write a new SQL migration |
| `pnpm db:psql` | open `psql` inside the container |
| `pnpm db:reset` | **delete all data**, start fresh, migrate |

Schema changes: edit `schema.ts` → `db:generate` → **read the SQL file** → `db:migrate` → commit both.
Never edit a migration that is already applied somewhere; add a new one.

## Try it

With the API, sign in as different people (table above). In the browser demo, use the user picker in the header.
Browser demo: data is seeded on first load; **Diagrams → Reset demo data** puts it back. With the API: `pnpm db:seed`.

| Diagram | As | You see |
|---|---|---|
| (list) | Akib / Farhana / Sam | Only the diagrams of their locations. A link to another branch's diagram says "Diagram not found". |
| Network_Overview_APAC | Akib (editor, author) | **Pending (owner)** — CR-0001 with change marks. *Withdraw change* returns it to edit. |
| Network_Overview_APAC | Nadia (reviewer, Asia) or Imran (approver) | **Review** — *Approve* publishes v4; *Return* sends it back. Tom (reviewer, Australia) cannot: not his location. |
| Network_Overview_APAC | Admin (head office) | **Pending (others)** — live v3 with a banner. |
| Sydney_DC_Core | Priya (admin) | **Locked** — Farhana is editing. Admin menu (⋮) → *Release edit lock*. |
| Australia_WAN | Farhana | Diagram links: Sydney opens; Manila is a locked card (outside her locations). |
| Manila_App_Tier | Akib | **View** → *Edit* → **Edit**. Try *Compare*, *Privacy*, *Export*. |
| Changes (header) | anyone | Task inbox: what waits for you, your own changes, other pending changes. |
| Admin (header) | Admin / Priya | Users (invite, role, locations, disable), Locations tree, Leave cover, Audit log. |
| any, History tab | anyone | **Old version** — read-only; editors can *Restore as draft*. |
| New diagram | Akib | **New / empty** canvas. |
| any | — | Turn off the network (DevTools → Offline) to see the **offline** banner. |

In edit mode:

- Drag shapes from **Shapes**, or linked assets from **Assets**, onto the canvas (or click them to add in the middle).
- Drop a shape on a **Host** or **Zone** to put it inside. The group grows to fit. Drag the corner handle to resize a group.
- Select a shape → drag the blue **+** to another shape to connect them.
- Select a connection → drag its ends to reconnect, drag the line to add bends, × to delete.
- Properties panel: label, shape type, link/unlink asset, edit asset attributes (they become part of the change request).
- Drag empty canvas to pan. Mouse wheel / trackpad scrolls; Ctrl/⌘ + wheel or pinch zooms.

| Key | Action |
|---|---|
| Delete / Backspace | delete selected |
| Ctrl/⌘ + Z | undo |
| Ctrl/⌘ + Shift + Z, Ctrl + Y | redo |
| Esc | clear selection |

## Import

- **Diagrams → Import**: diagrams.net (`.drawio`, `.xml`, compressed or plain) and Visio (`.vsdx`). Shapes are redrawn
  in the platform style, typed from stencil names, and linked to assets (by shape data, an asset ID in the label, or
  exact name). A review list shows what was guessed; the preview highlights open items in amber. Saves as a draft.
- **Inventory → Import from Excel**: `.xlsx` or `.csv`. Map columns → check rows (new / update / no change / warnings /
  errors) → import valid rows. "Download template" gives a CSV to start from.
- Try them with `apps/web/public/samples/network-apac.drawio` and `assets-apac.xlsx` (links on each import page).
  More test files (Visio, multi-page, compressed, CSV, bad columns, broken files) with expected results: `samples/import-demo-files/README.md`.
- Not supported: old `.vsd`/`.xls` (save as `.vsdx`/`.xlsx`), lines with a loose end (e.g. a backbone drawn as a line),
  Excel dates (come in as numbers), formulas (the last saved value is used).

## Projects

```
apps/
  web/                    Next.js (App Router)
    src/app/diagrams/     list page and /diagrams/[id] editor route
    src/components/editor Editor (state + commands), Canvas, Palette, Inspector, ModeBanner, Dialogs
    src/lib/              repo.ts (local storage repository), mode.ts (+ tests), users.ts, session.ts
  api/                    NestJS on the Fastify adapter — GET /api/health only
packages/
  diagram-model/          our document format: Zod schemas, diff(), validation, ids, sample data (+ tests)
  diagram-engine/         DiagramEngine interface + JointJS implementation (only place that imports JointJS)
```

Dependency direction: `web → diagram-engine → diagram-model`. The model has no UI or DOM code, so the API can use it too
(validate documents on save, compute diffs for change requests and the AI summary).

## Design rules in the code

1. **We own the document format.** `DiagramDoc` (schemaVersion 1) is what gets saved. JointJS only renders and edits it.
   The UI talks to the `DiagramEngine` interface, never to JointJS. Changing the engine later = one new class.
2. **Shapes store `assetId` only.** Names, data classes and attributes are read from the inventory when drawing.
3. **Overlays are computed, never saved.** Change marks, privacy colours and "not linked" dots are CSS classes added by
   highlighters (`packages/diagram-engine/src/lib/theme.ts`).
4. **One `diff(live, draft)`** feeds canvas marks, the Changes list, compare view and the submit dialog
   (and later the AI summary). They cannot disagree.
5. **Stable app ids.** UUID v7 from `newId()` for shapes and connections.
6. **Mode is a pure function** — `computeMode(record, user, ui)` in `apps/web/src/lib/mode.ts`, unit tested.
7. **No editing while a change is pending.** Withdraw or return gives the draft back to its author.

## Open-source libraries

| Library | Licence | Used for |
|---|---|---|
| @joint/core 4.3 | MPL-2.0 | diagram rendering and interaction |
| next 16, react 19 | MIT | front end |
| @nestjs/* 11, fastify | MIT | API scaffold |
| zod 4 | MIT | document schema |
| zustand 5 | MIT | session and small shared stores |
| drizzle-orm, pg | Apache-2.0, MIT | database access |
| @node-rs/argon2 | MIT | password hashing (Argon2id) |
| @fastify/cookie | MIT | session cookie |
| nodemailer | MIT-0 | email (SMTP) |
| Mailpit (dev only, Docker) | MIT | catches emails locally |
| @fontsource-variable/inter, space-grotesk | OFL-1.1 | fonts (self-hosted, no Google Fonts call) |
| nx 24 | MIT | monorepo tooling |

MPL-2.0 is file-level copyleft: using `@joint/core` as a normal dependency is fine in a closed-source product.
Only if we **change JointJS's own source files** must we publish those changed files.

## What JointJS+ would have given us, and what we did instead

| JointJS+ feature | Here |
|---|---|
| CommandManager (undo/redo) | document snapshots in the editor (max 100 steps) |
| FreeTransform (resize any shape) | asset cards are fixed size by design; groups resize with a small custom `Control` tool |
| Export plugin | own SVG export (inlines overlay CSS) and PNG via canvas |
| Visio import | not in this scope — plan it on the server (the .vsdx is a zip of XML) |
| Selection (multi-select, rubber band) | single selection only — **next to build** |
| Stencil, Inspector, Halo | own React palette, properties panel and element tools |

## Not done yet (next steps)

- **Open BA questions** decide some defaults (one role per user, read scope = write scope, one-step approval by
  default — `APPROVAL_STEPS=2` turns on reviewer → approver). See the "Access, Users, Rollback & Diagram Links" doc.
- **Assets on the server**: the API serves the scoped asset list; inventory editing and Excel import still use the
  browser demo.
- Restoring an old version does not roll back asset values changed later (the restore dialog lists them).
- No live updates: another user's lock or approval shows after a reload.
- SSO (OpenID Connect) and two-factor sign-in; per-IP rate limiting of sign-in.
- Multi-select, copy/paste, align, keyboard nudge.
- Undo does not cover asset attribute edits (they are saved in the draft immediately).
- Dashboard page (header link greyed out).
- The Docker images are written but were not built in this session (no registry access here) — run `pnpm stack:up`.
- Performance test at 300 shapes, mainly the `manhattan` router. If it is slow, switch busy links to `rightAngle`.
- Browser tests (Playwright) for the main flows.
