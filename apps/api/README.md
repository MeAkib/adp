# api

NestJS 11 on Fastify. Owns the diagram workflow and access rules: the web app sends commands, the API checks
role × location scope and the workflow rules in a transaction and returns the new record. Types, request schemas and
the access policy are shared with the web app through `@adp/diagram-model` (`api.ts`, `access.ts`).

## Access in one paragraph

Every request passes four gates: **who** (session cookie → user, role, grants, active leave cover, read fresh from the
DB) → **where** (the diagram's location path must start with one of the user's grant paths; otherwise `404`) →
**what** (`can(user, permission, path)`; otherwise `403`) → **now** (lock holder, one pending change, four-eyes,
two-step; otherwise `409`). Locations form a tree; a grant covers everything below it; head office = a grant on the
root. Lists filter in SQL (`inScopeSql`), so paging and counts stay correct.

## Endpoints (`/api`)

Scope applies to everything below: outside your locations a diagram, asset or user is "not found".

| Method | Path | Who | What |
| --- | --- | --- | --- |
| GET | `/health`, `/health/ready` | anyone | liveness; DB check |
| POST | `/auth/sign-in` | anyone | `{ email, password }` → session cookie + `SessionUser`. 5 failures → locked 15 min (`429`) |
| POST | `/auth/sign-out` | anyone | ends the session |
| GET | `/auth/me` | signed-in | `SessionUser` (role, grants, scope, leave cover, settings) |
| GET | `/auth/token?token=` | anyone | who an invite/reset link is for |
| POST | `/auth/set-password` | anyone with a link | `{ token, password }` → signed in; other sessions end |
| POST | `/auth/forgot-password` | anyone | `{ email }` → emails a reset link (always 204) |
| POST | `/auth/change-password` | signed-in | `{ current, password }`; other sessions end |
| GET | `/diagrams` | signed-in | list in scope (`DiagramSummary[]`) |
| POST | `/diagrams` | editor, admin (in that location) | create `{ name, locationId, doc? }`; creator gets draft + lock |
| GET | `/diagrams/refs?ids=` | signed-in | link targets; out of scope → `accessible: false` (name + location only) |
| GET | `/diagrams/:id` | in scope | `DiagramRecord` |
| GET | `/diagrams/:id/links` | in scope | outgoing / incoming diagram links (live versions) |
| GET | `/diagrams/:id/versions/:v` | in scope | document of an old version |
| GET | `/diagrams/:id/versions/:v/restore-check` | in scope | what a restore would not bring back (asset values, missing items) |
| POST | `/diagrams/:id/edit` | editor, admin | take the lock (an idle lock can be taken over) |
| PUT | `/diagrams/:id/draft` | lock holder | autosave `{ doc, assetEdits }` (keeps the lock alive) |
| DELETE | `/diagrams/:id/draft` | lock holder | discard draft, release lock |
| POST | `/diagrams/:id/submit` | lock holder | `{ note }` → change request; emails reviewers in scope |
| POST | `/diagrams/:id/withdraw` | author | pending → withdrawn, author gets the lock back |
| POST | `/diagrams/:id/approve` | reviewer/approver/admin in scope, not the author | one-step: live. Two-step: step 1 (review) then a different approver |
| POST | `/diagrams/:id/return` | same as approve | `{ comment }` → author gets draft + lock back |
| POST | `/diagrams/:id/restore` | editor, admin | `{ version }` → copy into my draft (live unchanged) |
| POST | `/diagrams/:id/unlock` | admin | release someone's lock (draft kept) |
| POST | `/diagrams/:id/move` | admin (both locations) | `{ locationId }` |
| DELETE | `/diagrams/:id[?force=true]` | admin | soft delete; blocked while other diagrams link here |
| GET | `/assets[?include=ID,…]` | signed-in | inventory in scope; `include` adds restricted cards from other locations |
| GET/POST | `/locations` | read: signed-in; write: admin | tree (own subtrees + ancestors); `{ name, parentId }` |
| PATCH/DELETE | `/locations/:id` | admin | rename / move (`parentId`) / delete an empty location |
| GET | `/locations/:id/move-preview?parentId=` | admin | who would gain or lose access |
| GET | `/users/directory` | signed-in | names only (for history, locks, reviews) |
| GET/POST | `/users` | admin | users in scope; create → invite link (in the response when no mail server) |
| PATCH | `/users/:id` | admin of all their locations | `{ name, role, locationIds }` |
| POST | `/users/:id/disable` · `/enable` · `/send-link` | same | disable (signs out, releases locks, withdraws pending) / enable or unlock / new invite or reset link |
| GET/POST | `/delegations` | signed-in | leave cover (own; admins: for people in their locations) |
| DELETE | `/delegations/:id` | the people involved, or an admin | end cover now |
| GET | `/audit[?entityId=&before=]` | admin | audit log; branch admins see their locations only |

Errors: `{ statusCode, code, message }`. `code` is stable (`unauthenticated`, `too_many_attempts`, `forbidden`,
`not_found`, `locked`, `pending_change`, `not_lock_holder`, `no_changes`, `invalid_doc`, `conflict`, …);
`message` is plain English for the user.

## Sign-in and sessions

- Passwords: Argon2id (`@node-rs/argon2`, prebuilt binaries — no node-gyp). Never a default password: the first admin
  comes from `pnpm admin:create` (or `BOOTSTRAP_ADMIN_EMAIL` in Docker) and sets a password through a one-time link.
- Sessions live in the `sessions` table (only `sha256(token)`); cookie `adp_session` is httpOnly, SameSite=Lax,
  Secure in production. Idle timeout 30 min, absolute 12 h (`SESSION_*`). Disable / password change ends sessions.
- CSRF: state-changing requests with a session cookie must send the `x-adp-client` header.
- `AUTH_MODE=dev` also accepts `x-user-id` (scripts, tests). `env.ts` refuses it when `NODE_ENV=production`.

## Mail

`MailService` sends through SMTP (`SMTP_HOST`…). Locally: Mailpit (`pnpm mail:up`, inbox http://localhost:8025).
Without `SMTP_HOST` emails are logged and admins get copyable invite links. Notifications follow scope: submit →
reviewers of that location; return/approve → author; head-office change to a branch diagram → that branch's staff.

## Tests

```bash
pnpm nx test api                                                          # unit tests; integration tests skipped
TEST_DATABASE_URL=postgres://adp:adp_dev_password@localhost:5432/adp_test pnpm nx test api   # + integration tests
```

Integration tests (real PostgreSQL 18) cover scope, the workflow, two-step approval, leave cover, links, lock
take-over, and over HTTP: cookies, CSRF header, lockout, invites, branch-admin limits, location moves, audit scope.
They migrate the test database and wipe + seed it before each test. Create it once: `pnpm db:psql` →
`create database adp_test;`.

## Docker

`apps/api/Dockerfile` (build from the repo root): builds the bundle, `pnpm deploy --prod` (~60 MB of dependencies),
runs migrations on start (`MIGRATE_ON_START=true`). See `compose.yaml` (`pnpm stack:up`).
