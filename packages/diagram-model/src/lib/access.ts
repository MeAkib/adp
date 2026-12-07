import type { UserRole } from './api';

/*
 * Who may do what, where. ONE set of pure functions used by the API (to enforce),
 * the web app (to show or hide buttons) and the browser-only demo (to enforce locally).
 *
 * Access = role (what you can do) × location scope (where you can do it).
 *
 * Locations form a tree. Each location has a `path` made of ids from the root down,
 * e.g. "/<root-id>/<australia-id>/<sydney-id>/". A user's scope is the list of paths of
 * the locations they were granted. A grant covers that location and everything under it,
 * so "is X in scope" is a prefix check — the same check the API runs in SQL (`LIKE path || '%'`).
 */

// ---------------------------------------------------------------- location tree

export interface LocationNode {
  id: string;
  name: string;
  parentId: string | null;
  /** Ids from the root down, with slashes: "/a/b/c/". */
  path: string;
}

/** Path of a new location under `parentPath` (null = a root). */
export const childPath = (parentPath: string | null, id: string) => `${parentPath ?? '/'}${id}/`;

/** True when `path` is `ancestor` or below it. */
export const isUnder = (path: string, ancestor: string) => path.startsWith(ancestor);

/** Ids on the path, root first. */
export const pathIds = (path: string) => path.split('/').filter(Boolean);

/** "Australia › Sydney DC" from a path and a name lookup. */
export function pathLabel(path: string, nameOf: (id: string) => string | undefined, skipRoot = true): string {
  const names = pathIds(path).map((id) => nameOf(id) ?? '…');
  return (skipRoot && names.length > 1 ? names.slice(1) : names).join(' › ');
}

/** Sort a flat list into tree order (parent before children, siblings by name) with depth. */
export function treeOrder<T extends LocationNode>(nodes: readonly T[]): (T & { depth: number })[] {
  const kids = new Map<string | null, T[]>();
  for (const n of nodes) {
    const k = nodes.some((p) => p.id === n.parentId) ? n.parentId : null;
    kids.set(k, [...(kids.get(k) ?? []), n]);
  }
  const out: (T & { depth: number })[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const n of [...(kids.get(parent) ?? [])].sort((a, b) => a.name.localeCompare(b.name))) {
      out.push({ ...n, depth });
      walk(n.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

// ---------------------------------------------------------------- principal + scope

export interface Principal {
  id: string;
  role: UserRole;
  /** Paths of the user's grants. Empty = sees nothing. */
  scope: readonly string[];
}

export const inScope = (scope: readonly string[], path: string) => scope.some((g) => isUnder(path, g));

/** Every path is inside the scope (e.g. a branch admin may manage a user only if all their grants are). */
export const coversAll = (scope: readonly string[], paths: readonly string[]) =>
  paths.every((p) => inScope(scope, p));

/** Has a grant on a root location (head office). */
export const hasRootScope = (scope: readonly string[]) => scope.some((g) => pathIds(g).length === 1);

// ---------------------------------------------------------------- roles

export type Permission =
  | 'view' // see diagrams, versions, assets
  | 'edit' // create, edit, submit, restore; asset edits as part of a change
  | 'review' // return a change; approve it (one-step) or approve step 1 (two-step)
  | 'approve' // final approval in two-step
  | 'admin'; // users, locations, force-unlock, move, delete, audit log

export const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  viewer: ['view'],
  editor: ['view', 'edit'],
  reviewer: ['view', 'review'],
  approver: ['view', 'review', 'approve'],
  admin: ['view', 'edit', 'review', 'approve', 'admin'],
};

export const ROLE_LABEL: Record<UserRole, string> = {
  admin: 'Admin',
  editor: 'Editor',
  reviewer: 'Reviewer',
  approver: 'Approver',
  viewer: 'Viewer',
};

export const ROLES = Object.keys(ROLE_PERMISSIONS) as UserRole[];

export const hasPermission = (role: UserRole, p: Permission) => ROLE_PERMISSIONS[role].includes(p);

/** Role allows it, and (when a location is given) the location is in scope. */
export function can(user: Principal, permission: Permission, locationPath?: string): boolean {
  if (!hasPermission(user.role, permission)) return false;
  return locationPath === undefined || inScope(user.scope, locationPath);
}

// ---------------------------------------------------------------- review / approval

/** 1 = one approval. 2 = reviewer, then a different approver (BRD reviewer + approver roles). */
export type ApprovalSteps = 1 | 2;
export type ReviewStage = 'review' | 'approval';

export interface PendingChange {
  submittedBy: string;
  stage: ReviewStage;
  /** Who did the review step (two-step, stage "approval"). */
  reviewedBy?: string | null;
}

export interface ReviewRights {
  canReturn: boolean;
  canApprove: boolean;
  /** Approving now makes the change live (false = approve step 1 of 2). */
  final: boolean;
  /** Why not, in plain English (for a tooltip). */
  reason?: string;
}

const NO = (reason: string): ReviewRights => ({ canReturn: false, canApprove: false, final: false, reason });

/**
 * What `user` may do with a pending change on a diagram at `locationPath`.
 * Four-eyes: never your own change; in two-step the approver must differ from the reviewer.
 */
export function reviewRights(
  user: Principal,
  change: PendingChange,
  locationPath: string,
  steps: ApprovalSteps,
): ReviewRights {
  if (!inScope(user.scope, locationPath)) return NO('This diagram is outside your locations.');
  if (change.submittedBy === user.id) return NO('You cannot review your own change.');
  if (steps === 1 || change.stage === 'review') {
    if (!hasPermission(user.role, 'review')) return NO('Only reviewers and approvers can review changes.');
    return { canReturn: true, canApprove: true, final: steps === 1 };
  }
  if (!hasPermission(user.role, 'approve')) return NO('Only approvers can give the final approval.');
  if (change.reviewedBy === user.id) return NO('You reviewed this change. Another approver must approve it.');
  return { canReturn: true, canApprove: true, final: true };
}

// ---------------------------------------------------------------- leave cover

export interface CoverGrant {
  /** The person on leave. */
  from: Principal;
  /** ISO times; the cover is active while starts ≤ now < ends. */
  startsAt: string;
  endsAt: string;
}

export const coverActive = (c: Pick<CoverGrant, 'startsAt' | 'endsAt'>, now = new Date()) =>
  new Date(c.startsAt) <= now && now < new Date(c.endsAt);

/**
 * Review rights including leave cover. The cover acts under their own name, using the rights of
 * the person on leave, only where BOTH have scope. Returns who it is on behalf of (null = own rights).
 */
export function reviewRightsWithCover(
  user: Principal,
  covers: readonly CoverGrant[],
  change: PendingChange,
  locationPath: string,
  steps: ApprovalSteps,
  now = new Date(),
): ReviewRights & { onBehalfOf: string | null } {
  const own = reviewRights(user, change, locationPath, steps);
  if (own.canApprove) return { ...own, onBehalfOf: null };
  for (const c of covers) {
    if (!coverActive(c, now) || !inScope(user.scope, locationPath)) continue;
    // the person on leave must not be the author either
    if (c.from.id === change.submittedBy) continue;
    const r = reviewRights({ ...c.from, id: user.id }, change, locationPath, steps);
    if (r.canApprove && change.reviewedBy !== c.from.id) return { ...r, onBehalfOf: c.from.id };
  }
  return { ...own, onBehalfOf: null };
}

// ---------------------------------------------------------------- edit lock

/** A lock with no activity for this long can be taken over by another editor. */
export const DEFAULT_LOCK_IDLE_MINUTES = 8 * 60;

export const lockExpired = (lastActivity: string, idleMinutes: number, now = new Date()) =>
  now.getTime() - new Date(lastActivity).getTime() > idleMinutes * 60_000;

// ---------------------------------------------------------------- misc

export const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('') || '?';
