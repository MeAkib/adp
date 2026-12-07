import { lockExpired, reviewRightsWithCover, type DiagramRecord, type ReviewRights } from '@adp/diagram-model';

import type { User } from './users';

/**
 * Editor modes from the UI design. "offline" is not a mode: it is a banner
 * on top of any mode, because edits still work and are kept on the device.
 */
export type EditorMode =
  | 'view' // live version, read-only
  | 'edit' // my draft, I hold the lock
  | 'returned' // my draft, reviewer sent it back
  | 'compare' // my draft vs live, read-only, with marks
  | 'pending-owner' // I submitted; waiting for review
  | 'pending-other' // someone else's change is pending; I see live
  | 'review' // I may review/approve the pending change (scope, role, four-eyes, leave cover)
  | 'locked' // someone else is editing
  | 'version'; // an older version, read-only

export interface UiState {
  compare: boolean;
  versionView: number | null;
}

/** What the user may do with the pending change (shared policy, same as the server). */
export function reviewRightsFor(r: Pick<DiagramRecord, 'change' | 'locationPath'>, user: User): (ReviewRights & { onBehalfOf: string | null }) | null {
  if (r.change?.status !== 'pending') return null;
  return reviewRightsWithCover(
    user,
    user.covers,
    { submittedBy: r.change.submittedBy, stage: r.change.stage, reviewedBy: r.change.reviewedBy },
    r.locationPath,
    r.change.steps,
  );
}

/** Someone else's lock with no activity for a long time: an editor may take it over. */
export const lockIsIdle = (r: DiagramRecord) => !!r.lock && lockExpired(r.lock.expiresAt, 0);

export function computeMode(r: DiagramRecord, user: User, ui: UiState): EditorMode {
  if (ui.versionView !== null) return 'version';

  if (r.change?.status === 'pending') {
    if (r.change.submittedBy === user.id) return 'pending-owner';
    return reviewRightsFor(r, user)?.canApprove ? 'review' : 'pending-other';
  }
  if (r.lock && r.lock.userId !== user.id) return 'locked';
  if (r.lock && r.lock.userId === user.id && r.draft) {
    if (ui.compare) return 'compare';
    return r.change?.status === 'returned' ? 'returned' : 'edit';
  }
  return 'view';
}

export const isEditable = (m: EditorMode) => m === 'edit' || m === 'returned';

/** Which document the canvas shows in each mode. */
export type Source = 'live' | 'draft' | 'review' | 'version';
export function sourceFor(m: EditorMode): Source {
  switch (m) {
    case 'edit':
    case 'returned':
      return 'draft';
    case 'compare':
    case 'pending-owner':
    case 'review':
      return 'review';
    case 'version':
      return 'version';
    default:
      return 'live';
  }
}
