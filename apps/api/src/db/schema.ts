import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  bigint,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
// Type-only imports: erased at build time, so the API has no runtime dependency on the model yet.
import type {
  AssetEdits,
  DataClass,
  DiagramDoc,
  ShapeType,
} from '@adp/diagram-model';

/*
 * Database schema (PostgreSQL 18). Source of truth for tables — change this file,
 * then run `pnpm db:generate` to create a SQL migration, review it, and `pnpm db:migrate`.
 *
 * Conventions
 * - Column names are written out in snake_case (no automatic casing; keeps the Drizzle v1 upgrade simple).
 * - IDs are UUID v7. The app passes `newId()`; the DB default `uuidv7()` is a safety net.
 * - Every timestamp is `timestamptz`.
 * - JSON columns are typed with `$type<>()` — this is a compile-time hint only.
 *   Always validate with the Zod schemas from @adp/diagram-model before writing.
 * - Nothing that is history is hard-deleted: diagrams and assets use `deleted_at`.
 */

const pk = () =>
  uuid('id')
    .primaryKey()
    .default(sql`uuidv7()`);
const createdAt = () =>
  timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());
const deletedAt = () => timestamp('deleted_at', { withTimezone: true });

// ---------------------------------------------------------------- enums
// Use a PG enum only for small, fixed sets from the BRD. Growing lists (shape types) stay text.

export const userRole = pgEnum('user_role', [
  'admin',
  'editor',
  'reviewer',
  'approver',
  'viewer',
]);
export const dataClass = pgEnum('data_class', [
  'personal',
  'financial',
  'health',
  'confidential',
]);
export const changeStatus = pgEnum('change_status', [
  'pending',
  'returned',
  'approved',
  'withdrawn',
]);
/** Two-step approval: a pending change is first reviewed, then approved. One-step stays in "review". */
export const changeStage = pgEnum('change_stage', ['review', 'approval']);
export const tokenPurpose = pgEnum('token_purpose', ['invite', 'reset']);

// ---------------------------------------------------------------- locations & users

/**
 * Location tree (organization › region › branch › site, any depth).
 * `path` = ids from the root down ("/<root>/<region>/<site>/"). A grant on a location covers
 * everything whose path starts with its path — one indexed prefix match, no recursive query.
 * Moving a location rewrites the paths of its subtree (cheap: hundreds of rows, not millions).
 */
export const locations = pgTable(
  'locations',
  {
    id: pk(),
    name: text('name').notNull(), // e.g. "Sydney DC"
    parentId: uuid('parent_id').references((): AnyPgColumn => locations.id),
    path: text('path').notNull(),
    createdAt: createdAt(),
    deletedAt: deletedAt(),
  },
  (t) => [
    // sibling names are unique (roots too: NULLS NOT DISTINCT)
    uniqueIndex('locations_parent_name_key')
      .on(sql`coalesce(${t.parentId}, '00000000-0000-0000-0000-000000000000'::uuid)`, sql`lower(${t.name})`)
      .where(sql`${t.deletedAt} is null`),
    uniqueIndex('locations_path_key').on(t.path),
    // prefix search: path LIKE '/a/b/%'
    index('locations_path_prefix_idx').on(t.path.op('text_pattern_ops')),
    check('locations_not_own_parent', sql`${t.parentId} is null or ${t.parentId} <> ${t.id}`),
  ],
);

export const users = pgTable(
  'users',
  {
    id: pk(),
    email: text('email').notNull(),
    name: text('name').notNull(),
    role: userRole('role').notNull().default('viewer'),
    /** Null until auth is built. Argon2id hash (NFR). */
    passwordHash: text('password_hash'),
    /** NFR: lock for 15 min after 5 failed sign-ins. */
    failedSignIns: integer('failed_sign_ins').notNull().default(0),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    disabledAt: timestamp('disabled_at', { withTimezone: true }),
    lastSignInAt: timestamp('last_sign_in_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('users_email_lower_key').on(sql`lower(${t.email})`)],
);

/**
 * Location grants: where a user has access. A grant covers that location and everything under it.
 * Admins need grants too: head office = a grant on the root location.
 */
export const userLocations = pgTable(
  'user_locations',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    locationId: uuid('location_id')
      .notNull()
      .references(() => locations.id),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.locationId] }),
    index('user_locations_location_idx').on(t.locationId),
  ],
);

/**
 * Server-side sessions. The cookie holds a random token; only its SHA-256 is stored, so a DB leak
 * does not give working sessions. Role and grants are read fresh on every request.
 */
export const sessions = pgTable(
  'sessions',
  {
    /** sha256(token), hex. */
    id: text('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
    /** Idle timeout (NFR: 30 min) counts from here. */
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
    /** Absolute limit, even when active. */
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    userAgent: text('user_agent').notNull().default(''),
    ip: text('ip').notNull().default(''),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);

/** One-time links: invite (set first password) and password reset. Stored as SHA-256 like sessions. */
export const userTokens = pgTable(
  'user_tokens',
  {
    id: text('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    purpose: tokenPurpose('purpose').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdBy: uuid('created_by').references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [index('user_tokens_user_idx').on(t.userId)],
);

/**
 * Leave cover (BRD): while active, `to_user` may review/approve with `from_user`'s rights,
 * where both have scope. Actions record "on behalf of".
 */
export const delegations = pgTable(
  'delegations',
  {
    id: pk(),
    fromUserId: uuid('from_user_id')
      .notNull()
      .references(() => users.id),
    toUserId: uuid('to_user_id')
      .notNull()
      .references(() => users.id),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    reason: text('reason').notNull().default(''),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (t) => [
    index('delegations_to_idx').on(t.toUserId, t.endsAt),
    index('delegations_from_idx').on(t.fromUserId, t.endsAt),
    check('delegations_not_self', sql`${t.fromUserId} <> ${t.toUserId}`),
    check('delegations_period', sql`${t.endsAt} > ${t.startsAt}`),
  ],
);

// ---------------------------------------------------------------- assets (inventory)

export const assets = pgTable(
  'assets',
  {
    /**
     * Business key, e.g. "VM-APP-01". Matches `Asset.id` and `Shape.assetId` in the model today.
     * Open decision: see docs — renaming a key would break links in saved diagrams.
     */
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    type: text('type').$type<ShapeType>().notNull(),
    locationId: uuid('location_id')
      .notNull()
      .references(() => locations.id),
    /** Inventory hierarchy (e.g. VM → host). */
    parentId: text('parent_id').references((): AnyPgColumn => assets.id),
    dataClasses: dataClass('data_classes')
      .array()
      .$type<DataClass[]>()
      .notNull()
      .default(sql`'{}'`),
    /** Free attributes (OS, IP, owner ...). */
    attrs: jsonb('attrs').$type<Record<string, string>>().notNull().default({}),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [
    index('assets_location_idx').on(t.locationId),
    index('assets_parent_idx').on(t.parentId),
    check(
      'assets_not_own_parent',
      sql`${t.parentId} is null or ${t.parentId} <> ${t.id}`,
    ),
  ],
);

// ---------------------------------------------------------------- diagrams

export const diagrams = pgTable(
  'diagrams',
  {
    id: pk(),
    name: text('name').notNull(),
    /** Folder path, e.g. "Networks / APAC". A real folders table comes with folder permissions. */
    folder: text('folder').notNull().default('My diagrams'),
    locationId: uuid('location_id')
      .notNull()
      .references(() => locations.id),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id),
    /** Latest approved version number. 0 = never approved. Copy of max(diagram_versions.version) for fast lists. */
    liveVersion: integer('live_version').notNull().default(0),
    /** Edit lock: one editor at a time. Changed only inside a command that holds the row lock. */
    lockedBy: uuid('locked_by').references(() => users.id),
    lockedAt: timestamp('locked_at', { withTimezone: true }),
    /** Last activity of the lock holder (autosave). After LOCK_IDLE_MINUTES another editor may take over. */
    lockSeenAt: timestamp('lock_seen_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [
    index('diagrams_location_idx').on(t.locationId),
    index('diagrams_owner_idx').on(t.ownerId),
    check(
      'diagrams_lock_pair',
      sql`(${t.lockedBy} is null) = (${t.lockedAt} is null)`,
    ),
  ],
);

/** Approved versions. Append-only: never UPDATE or DELETE a row. Full snapshot per version. */
export const diagramVersions = pgTable(
  'diagram_versions',
  {
    diagramId: uuid('diagram_id')
      .notNull()
      .references(() => diagrams.id),
    version: integer('version').notNull(),
    doc: jsonb('doc').$type<DiagramDoc>().notNull(),
    /** Asset attribute edits applied with this version (for history). */
    assetEdits: jsonb('asset_edits').$type<AssetEdits>().notNull().default({}),
    changeRequestId: uuid('change_request_id').references(
      (): AnyPgColumn => changeRequests.id,
    ),
    approvedBy: uuid('approved_by')
      .notNull()
      .references(() => users.id),
    approvedAt: timestamp('approved_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    note: text('note').notNull().default(''),
  },
  (t) => [
    primaryKey({ columns: [t.diagramId, t.version] }),
    check('diagram_versions_positive', sql`${t.version} > 0`),
  ],
);

/** Work in progress. At most one draft per diagram (the lock holder's). */
export const diagramDrafts = pgTable('diagram_drafts', {
  diagramId: uuid('diagram_id')
    .primaryKey()
    .references(() => diagrams.id, { onDelete: 'cascade' }),
  doc: jsonb('doc').$type<DiagramDoc>().notNull(),
  assetEdits: jsonb('asset_edits').$type<AssetEdits>().notNull().default({}),
  /** Live version the draft started from — used by diff() and to detect a stale draft. */
  baseVersion: integer('base_version').notNull(),
  authorId: uuid('author_id')
    .notNull()
    .references(() => users.id),
  updatedAt: updatedAt(),
});

/**
 * Change request = frozen snapshot of a draft sent for review.
 * `doc` and `asset_edits` never change after submit, so review, audit and the AI summary
 * all see exactly what was submitted.
 */
export const changeRequests = pgTable(
  'change_requests',
  {
    id: pk(),
    /** Human number shown as CR-0042. */
    number: integer('number').notNull().unique().generatedAlwaysAsIdentity(),
    diagramId: uuid('diagram_id')
      .notNull()
      .references(() => diagrams.id),
    status: changeStatus('status').notNull().default('pending'),
    baseVersion: integer('base_version').notNull(),
    doc: jsonb('doc').$type<DiagramDoc>().notNull(),
    assetEdits: jsonb('asset_edits').$type<AssetEdits>().notNull().default({}),
    note: text('note').notNull().default(''),
    submittedBy: uuid('submitted_by')
      .notNull()
      .references(() => users.id),
    submittedAt: timestamp('submitted_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    /** "review" → "approval" (two-step). One-step changes stay in "review". */
    stage: changeStage('stage').notNull().default('review'),
    /** Who did the review step (two-step step 1), or returned it, or approved it (one-step). */
    reviewedBy: uuid('reviewed_by').references(() => users.id),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    /** Leave cover: the review step was done on behalf of this user. */
    reviewedOnBehalfOf: uuid('reviewed_on_behalf_of').references(() => users.id),
    reviewComment: text('review_comment'),
    /** Final approval. */
    approvedBy: uuid('approved_by').references(() => users.id),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    approvedOnBehalfOf: uuid('approved_on_behalf_of').references(() => users.id),
  },
  (t) => [
    // Business rule in the DB: only one pending change per diagram (BA question 1 — current assumption).
    uniqueIndex('change_requests_one_pending_per_diagram')
      .on(t.diagramId)
      .where(sql`${t.status} = 'pending'`),
    // Change history of one diagram.
    index('change_requests_diagram_idx').on(t.diagramId, t.submittedAt),
    // Task inbox: "pending changes, newest first".
    index('change_requests_status_submitted_idx').on(t.status, t.submittedAt),
  ],
);

/**
 * Index of link shapes in each diagram's LIVE version (rewritten on approval).
 * The document is the source of truth; this table answers "what links here" and guards deletes.
 */
export const diagramLinks = pgTable(
  'diagram_links',
  {
    fromDiagramId: uuid('from_diagram_id')
      .notNull()
      .references(() => diagrams.id),
    /** No FK: a link may point to a diagram that was later deleted (shown as "missing"). */
    toDiagramId: uuid('to_diagram_id').notNull(),
    version: integer('version').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.fromDiagramId, t.toDiagramId] }),
    index('diagram_links_to_idx').on(t.toDiagramId),
  ],
);

// ---------------------------------------------------------------- audit log

/** Append-only. Written in the same transaction as the change it records. */
export const auditLog = pgTable(
  'audit_log',
  {
    id: bigint('id', { mode: 'number' })
      .primaryKey()
      .generatedAlwaysAsIdentity(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
    /** Null = system action. */
    actorId: uuid('actor_id').references(() => users.id),
    action: text('action').notNull(), // e.g. "diagram.approve", "asset.update", "auth.sign_in_failed"
    entityType: text('entity_type').notNull(), // "diagram" | "asset" | "user" | "change_request"
    entityId: text('entity_id').notNull(), // text: asset ids are business keys
    /** Location of the entity (for scoped audit views). Null = organization-wide (sign-in, users with no grants). */
    locationId: uuid('location_id').references(() => locations.id),
    /** Leave cover: the actor acted on behalf of this user. */
    onBehalfOf: uuid('on_behalf_of').references(() => users.id),
    details: jsonb('details')
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
  },
  (t) => [
    index('audit_log_entity_idx').on(t.entityType, t.entityId, t.at),
    index('audit_log_at_idx').on(t.at),
    index('audit_log_location_idx').on(t.locationId, t.at),
  ],
);
