import { Icon } from '@/components/Icon';
import { lockIsIdle, reviewRightsFor, type EditorMode } from '@/lib/mode';
import type { DiagramRecord } from '@/lib/repo';
import { canEdit, type User } from '@/lib/users';

import type { Workflow } from './hooks/useWorkflow';

/**
 * The buttons that move a diagram through its workflow. Which ones show depends on the mode
 * and on the shared policy (role × location, four-eyes, two-step, leave cover).
 */
export function WorkflowActions(p: {
  mode: EditorMode;
  record: DiagramRecord;
  user: User;
  online: boolean;
  workflow: Workflow;
  onOpenSubmit: () => void;
  onOpenReturn: () => void;
  onBackToEditing: () => void;
  onBackToCurrent: () => void;
  onRestore: () => void;
}) {
  const { mode, record, user, online, workflow: w } = p;
  const busy = w.busy;
  const mayEdit = canEdit(user, record.locationPath);
  switch (mode) {
    case 'view':
      return mayEdit ? (
        <button className="ui-btn ui-btn--primary" onClick={() => void w.startEdit()} disabled={busy}>
          <Icon name="edit" /> Edit
        </button>
      ) : null;
    case 'locked':
      // no autosave for a long time: another editor may take over (the old draft is kept in the audit log)
      return mayEdit && lockIsIdle(record) ? (
        <button
          className="ui-btn"
          onClick={() => window.confirm('Take over editing? The other draft is kept in the audit log.') && void w.startEdit()}
          disabled={busy}
        >
          <Icon name="edit" /> Take over editing
        </button>
      ) : null;
    case 'edit':
    case 'returned':
      return (
        <>
          <button className="ui-btn ui-btn--danger" onClick={() => void w.discardDraft()} disabled={busy}>
            Discard draft
          </button>
          <button
            className="ui-btn ui-btn--primary"
            disabled={!online || busy}
            title={online ? undefined : 'You are offline'}
            onClick={p.onOpenSubmit}
          >
            <Icon name="send" /> Submit for review
          </button>
        </>
      );
    case 'compare':
      return (
        <button className="ui-btn ui-btn--primary" onClick={p.onBackToEditing}>
          Back to editing
        </button>
      );
    case 'pending-owner':
      return (
        <button className="ui-btn" onClick={() => void w.withdraw()} disabled={busy}>
          Withdraw change
        </button>
      );
    case 'review': {
      const rights = reviewRightsFor(record, user);
      return (
        <>
          <button className="ui-btn" disabled={!online || busy} onClick={p.onOpenReturn}>
            Return
          </button>
          <button className="ui-btn ui-btn--primary" disabled={!online || busy} onClick={() => void w.approve()}>
            <Icon name="check" /> {rights?.final === false ? 'Approve review (step 1 of 2)' : 'Approve'}
          </button>
        </>
      );
    }
    case 'version':
      return (
        <>
          <button className="ui-btn" onClick={p.onBackToCurrent}>
            Back to current
          </button>
          {mayEdit && record.change?.status !== 'pending' && (!record.lock || record.lock.userId === user.id || lockIsIdle(record)) && (
            <button
              className="ui-btn ui-btn--primary"
              onClick={p.onRestore}
              disabled={busy}
              title="Copy this version into a draft. It goes live only after approval."
            >
              Restore as draft
            </button>
          )}
        </>
      );
    default:
      return null;
  }
}
