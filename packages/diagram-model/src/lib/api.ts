import { z } from 'zod';

import { DiagramDocSchema, type DiagramDoc } from './schema';

import type { ApprovalSteps, CoverGrant, ReviewStage } from './access';
import type { AssetEdits } from './assets';

/*
 * Contract between the web app and the API. Both sides import these types, so a
 * renamed field is a compile error on both sides, not a runtime surprise.
 * Request bodies are Zod schemas: the API validates with them, the web app can too.
 */

// ---------------------------------------------------------------- responses

export type UserRole = 'admin' | 'editor' | 'reviewer' | 'approver' | 'viewer';

export interface LockInfo {
  userId: string;
  since: string;
  /** After this time another editor may take the lock over (no activity). */
  expiresAt: string;
}

/** The active change request: pending, or returned to the author (while their draft exists). */
export interface ChangeInfo {
  id: string;
  /** Human label, e.g. "CR-0042". */
  label: string;
  status: 'pending' | 'returned';
  /** Two-step approval: "review" first, then "approval". Always "review" in one-step. */
  stage: ReviewStage;
  /** Approval steps in force on the server (1 or 2). */
  steps: ApprovalSteps;
  submittedBy: string;
  submittedAt: string;
  note: string;
  reviewComment?: string;
  /** Who reviewed (step 1) or returned it. */
  reviewedBy?: string;
  /** Leave cover: the review step was done on behalf of this user. */
  reviewedOnBehalfOf?: string;
}

export interface VersionMeta {
  version: number;
  approvedAt: string;
  approvedBy: string;
  note: string;
}

export interface DraftInfo {
  doc: DiagramDoc;
  assetEdits: AssetEdits;
  authorId: string;
  updatedAt: string;
}

/** One row in the diagram list. */
export interface DiagramSummary {
  id: string;
  name: string;
  folder: string;
  /** Location name, e.g. "Sydney DC". */
  location: string;
  locationId: string;
  /** Location path ("/root/…/id/"), for scope checks in the browser. */
  locationPath: string;
  ownerId: string;
  /** 0 = never approved. */
  liveVersion: number;
  lock: LockInfo | null;
  change: ChangeInfo | null;
  updatedAt: string;
}

/**
 * Everything the editor needs. Old versions are listed without their documents;
 * load one with `GET /diagrams/:id/versions/:version` (keeps this response small).
 */
export interface DiagramRecord extends DiagramSummary {
  liveDoc: DiagramDoc;
  versions: VersionMeta[];
  draft: DraftInfo | null;
}

/** Error body for 4xx responses. `code` is stable; `message` is plain English for the user. */
export interface ApiError {
  statusCode: number;
  code: ApiErrorCode;
  message: string;
}

export type ApiErrorCode =
  | 'not_found'
  | 'forbidden'
  | 'unauthenticated'
  | 'locked'
  | 'pending_change'
  | 'not_lock_holder'
  | 'no_changes'
  | 'invalid_doc'
  | 'invalid_request'
  | 'conflict'
  | 'too_many_attempts';

// ---------------------------------------------------------------- requests

const text = (max: number) => z.string().trim().max(max);

export const AssetEditsSchema = z.record(z.string().max(100), z.record(z.string().max(100), z.string().max(2000)));

export const CreateDiagramBody = z.object({
  name: text(120).min(1),
  folder: text(200).min(1).optional(),
  /** Location id. Must be in the user's scope. Default: the user's first location where they can edit. */
  locationId: z.uuid().optional(),
  /** Location name, e.g. "Manila DC" (older clients, imports). `locationId` wins. */
  location: text(120).min(1).optional(),
  /** Start from this document (import). Empty canvas when left out. */
  doc: DiagramDocSchema.optional(),
});
export type CreateDiagramBody = z.infer<typeof CreateDiagramBody>;

export const SaveDraftBody = z.object({
  doc: DiagramDocSchema,
  assetEdits: AssetEditsSchema,
});
export type SaveDraftBody = z.infer<typeof SaveDraftBody>;

export const SubmitBody = z.object({ note: text(1000).min(1) });
export type SubmitBody = z.infer<typeof SubmitBody>;

export const ReturnBody = z.object({ comment: text(1000).min(1) });
export type ReturnBody = z.infer<typeof ReturnBody>;

export const RestoreBody = z.object({ version: z.number().int().positive() });
export type RestoreBody = z.infer<typeof RestoreBody>;

/** Display label for a change request number. */
export const changeLabel = (n: number) => `CR-${String(n).padStart(4, '0')}`;

// ================================================================ access, users, locations

/** Location as one user sees it. Ancestors of their locations are included (for the breadcrumb) with `inScope: false`. */
export interface LocationInfo {
  id: string;
  name: string;
  parentId: string | null;
  path: string;
  inScope: boolean;
  diagramCount: number;
  assetCount: number;
  childCount: number;
}

export interface GrantInfo {
  locationId: string;
  name: string;
  path: string;
}

/** The signed-in user (`GET /auth/me`). */
export interface SessionUser {
  id: string;
  name: string;
  initials: string;
  email: string;
  role: UserRole;
  grants: GrantInfo[];
  /** Grant paths (same as grants[].path). */
  scope: string[];
  /** Active leave cover where this user covers someone (so the UI can offer Approve). */
  covers: CoverGrant[];
  /** Server settings the UI needs. */
  settings: { approvalSteps: ApprovalSteps; lockIdleMinutes: number; mailConfigured: boolean };
}

/** Minimal user card for names in history, locks and reviews (`GET /users/directory`). */
export interface DirectoryUser {
  id: string;
  name: string;
  initials: string;
  role: UserRole;
  active: boolean;
}

/** A user in the admin list. */
export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  grants: GrantInfo[];
  status: 'active' | 'invited' | 'disabled' | 'locked';
  lastSignInAt: string | null;
  createdAt: string;
  /** The current admin may change this user (all their grants are inside the admin's scope, and it is not themself). */
  canManage: boolean;
}

/** Result of creating a user or sending a new link. `link` is returned only when no mail server is configured. */
export interface InviteResult {
  user: AdminUser;
  emailed: boolean;
  link?: string;
}

export interface DelegationInfo {
  id: string;
  fromUserId: string;
  fromName: string;
  toUserId: string;
  toName: string;
  startsAt: string;
  endsAt: string;
  reason: string;
  active: boolean;
  revoked: boolean;
}

export interface AuditEntry {
  id: number;
  at: string;
  actorId: string | null;
  actorName: string | null;
  /** Leave cover: acted on behalf of this user. */
  onBehalfOf: string | null;
  action: string;
  entityType: string;
  entityId: string;
  entityName: string | null;
  location: string | null;
  details: Record<string, unknown>;
}

/** A diagram that a link shape points to, as this user may see it. */
export interface DiagramRef {
  id: string;
  /** Null when the diagram was deleted. */
  name: string | null;
  location: string | null;
  /** The user may open it. Out of scope: name and location only (a locked card). */
  accessible: boolean;
}

export interface DiagramLinks {
  /** Diagrams the live version links to. */
  outgoing: DiagramRef[];
  /** Diagrams whose live version links here. */
  incoming: DiagramRef[];
}

/** What restoring an old version would bring back — and what it would not. */
export interface RestoreCheck {
  version: number;
  /** Asset values changed by later approvals. Restoring the diagram does NOT undo these. */
  laterAssetEdits: { version: number; assetId: string; attrs: Record<string, string> }[];
  /** Assets used in that version that no longer exist. */
  missingAssets: string[];
  /** Diagrams that version links to that no longer exist. */
  missingLinks: string[];
}

const password = z.string().min(10, 'Use at least 10 characters.').max(200);
const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address.')).pipe(z.string().max(200));
const role = z.enum(['admin', 'editor', 'reviewer', 'approver', 'viewer']);

export const SignInBody = z.object({ email: z.string().trim().toLowerCase().max(200), password: z.string().max(200) });
export type SignInBody = z.infer<typeof SignInBody>;

export const SetPasswordBody = z.object({ token: z.string().min(20).max(200), password });
export type SetPasswordBody = z.infer<typeof SetPasswordBody>;

export const ForgotPasswordBody = z.object({ email });
export type ForgotPasswordBody = z.infer<typeof ForgotPasswordBody>;

export const ChangePasswordBody = z.object({ current: z.string().max(200), password });
export type ChangePasswordBody = z.infer<typeof ChangePasswordBody>;

export const CreateUserBody = z.object({
  name: text(120).min(1),
  email,
  role,
  locationIds: z.array(z.uuid()).min(1, 'Give the user at least one location.').max(50),
});
export type CreateUserBody = z.infer<typeof CreateUserBody>;

export const UpdateUserBody = z.object({
  name: text(120).min(1).optional(),
  role: role.optional(),
  locationIds: z.array(z.uuid()).min(1, 'Give the user at least one location.').max(50).optional(),
});
export type UpdateUserBody = z.infer<typeof UpdateUserBody>;

export const CreateLocationBody = z.object({ name: text(120).min(1), parentId: z.uuid() });
export type CreateLocationBody = z.infer<typeof CreateLocationBody>;

export const UpdateLocationBody = z.object({ name: text(120).min(1).optional(), parentId: z.uuid().optional() });
export type UpdateLocationBody = z.infer<typeof UpdateLocationBody>;

export const CreateDelegationBody = z
  .object({
    /** Admins may set up cover for someone else. Default: me. */
    fromUserId: z.uuid().optional(),
    toUserId: z.uuid(),
    startsAt: z.iso.datetime({ offset: true }),
    endsAt: z.iso.datetime({ offset: true }),
    reason: text(300).default(''),
  })
  .refine((b) => new Date(b.endsAt) > new Date(b.startsAt), { message: 'The end must be after the start.', path: ['endsAt'] });
export type CreateDelegationBody = z.infer<typeof CreateDelegationBody>;

export const MoveDiagramBody = z.object({ locationId: z.uuid() });
export type MoveDiagramBody = z.infer<typeof MoveDiagramBody>;
