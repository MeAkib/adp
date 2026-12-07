import { liveVersion, type DiagramSummary } from '@/lib/repo';
import { userName } from '@/lib/users';

/** One chip that says where a diagram is in its life cycle. */
export function StatusChip({ record: r }: { record: DiagramSummary }) {
  if (r.change?.status === 'pending') {
    return <span className="ui-chip ui-chip--pending">Pending review · {r.change.label}</span>;
  }
  if (r.change?.status === 'returned') {
    return <span className="ui-chip ui-chip--returned">Returned · {r.change.label}</span>;
  }
  if (r.lock) {
    return <span className="ui-chip ui-chip--draft">Editing · {userName(r.lock.userId).split(' ')[0]}</span>;
  }
  if (liveVersion(r)) return <span className="ui-chip ui-chip--live">Live</span>;
  return <span className="ui-chip">Draft</span>;
}
