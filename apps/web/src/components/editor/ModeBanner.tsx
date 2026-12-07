import type { DiffResult } from '@adp/diagram-model';
import { summarize } from '@adp/diagram-model';

import { Icon } from '@/components/Icon';
import { lockIsIdle, reviewRightsFor, type EditorMode } from '@/lib/mode';
import { liveVersion, type DiagramRecord } from '@/lib/repo';
import { userName, type User } from '@/lib/users';

import styles from './ModeBanner.module.css';

const time = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

interface Props {
  mode: EditorMode;
  record: DiagramRecord;
  diff: DiffResult | null;
  versionView: number | null;
  online: boolean;
  /** Where drafts are saved: decides what the offline banner promises. */
  storage: 'api' | 'local';
  user: User;
}

/** "Step 2 of 2 (reviewed by Nadia)" etc. for two-step approval. */
function stageText(r: DiagramRecord) {
  const c = r.change;
  if (!c || c.steps !== 2) return '';
  return c.stage === 'review'
    ? ' Step 1 of 2: review.'
    : ` Step 2 of 2: final approval (reviewed by ${userName(c.reviewedBy)}).`;
}

/** One line under the toolbar that says what mode you are in and why. */
export function ModeBanner({ mode, record: r, diff, versionView, online, storage, user }: Props) {
  const live = liveVersion(r);
  const banners: React.ReactNode[] = [];

  if (!online) {
    banners.push(
      <div key="offline" className={`${styles.banner} ${styles.bannerGrey}`} role="status">
        <Icon name="offline" /> You are offline.{' '}
        {storage === 'api'
          ? 'Keep this tab open: your latest edits are sent when the connection is back.'
          : 'Your draft is saved on this device.'}{' '}
        Submit and review need a connection.
      </div>,
    );
  }

  switch (mode) {
    case 'edit':
      if (!live) {
        banners.push(
          <div key="m" className={`${styles.banner} ${styles.bannerBlue}`}>
            <Icon name="edit" /> New diagram. Nothing is live yet — submit it for review to publish v1.
          </div>,
        );
      }
      break;
    case 'returned':
      banners.push(
        <div key="m" className={`${styles.banner} ${styles.bannerRed}`} role="status">
          <Icon name="alert" />
          <span>
            <strong>{r.change?.label} was returned</strong> by {userName(r.change?.reviewedBy)}: “
            {r.change?.reviewComment}
            ”. Fix the draft and submit again.
          </span>
        </div>,
      );
      break;
    case 'compare':
      banners.push(
        <div key="m" className={`${styles.banner} ${styles.bannerBlue}`}>
          <Icon name="compare" /> Comparing your draft with live v{live || 0} — {diff ? summarize(diff) : 'no changes'}.
          Read-only.
        </div>,
      );
      break;
    case 'pending-owner':
      banners.push(
        <div key="m" className={`${styles.banner} ${styles.bannerAmber}`} role="status">
          <Icon name="clock" />
          <span>
            <strong>{r.change?.label} is waiting for review</strong> (submitted {r.change && time(r.change.submittedAt)}
            ).{stageText(r)} You cannot edit until it is approved, returned or withdrawn.
          </span>
        </div>,
      );
      break;
    case 'review': {
      const cover = reviewRightsFor(r, user)?.onBehalfOf;
      banners.push(
        <div key="m" className={`${styles.banner} ${styles.bannerAmber}`}>
          <Icon name="clock" />
          <span>
            <strong>Review {r.change?.label}</strong> from {userName(r.change?.submittedBy)}: “{r.change?.note}”
            {stageText(r)}
            {cover && ` You act as leave cover for ${userName(cover)}.`}
          </span>
        </div>,
      );
      break;
    }
    case 'pending-other':
      banners.push(
        <div key="m" className={`${styles.banner} ${styles.bannerAmber}`}>
          <Icon name="clock" /> A change ({r.change?.label} by {userName(r.change?.submittedBy)}) is waiting for review.
          {stageText(r)} You are viewing live v{live}.
        </div>,
      );
      break;
    case 'locked':
      banners.push(
        <div key="m" className={`${styles.banner} ${styles.bannerGrey}`}>
          <Icon name="lock" /> {userName(r.lock?.userId)} is editing this diagram (since {r.lock && time(r.lock.since)}
          ). You are viewing live v{live}.
          {lockIsIdle(r) && ' There has been no activity for a long time: an editor can take over.'}
        </div>,
      );
      break;
    case 'version': {
      const v = r.versions.find((x) => x.version === versionView);
      banners.push(
        <div key="m" className={`${styles.banner} ${styles.bannerBlue}`}>
          <Icon name="history" /> You are viewing v{versionView}
          {v && ` (approved ${time(v.approvedAt)} by ${userName(v.approvedBy)})`}. This is an old version and is
          read-only.
        </div>,
      );
      break;
    }
  }
  return banners.length ? <div className={styles.banners}>{banners}</div> : null;
}

/** Red, dismissible banner for a command or load error (same look as the mode banners). */
export function ErrorBanner({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  return (
    <div className={`${styles.banner} ${styles.bannerRed}`} role="alert">
      <Icon name="alert" /> {message}
      <button className={`ui-btn ui-btn--ghost ${styles.bannerAction}`} onClick={onDismiss}>
        Dismiss
      </button>
    </div>
  );
}
