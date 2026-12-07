import { Icon } from '@/components/Icon';
import { liveVersion, type DiagramRecord } from '@/lib/repo';
import { userName } from '@/lib/users';

import styles from './inspector.module.css';
import { formatDateTime } from './types';

/** Approved versions, newest first. Older ones open read-only. */
export function HistoryPanel(p: {
  record: DiagramRecord;
  versionView: number | null;
  onViewVersion: (v: number | null) => void;
}) {
  const versions = [...p.record.versions].reverse();
  const live = liveVersion(p.record);
  return (
    <div>
      {versions.length === 0 && <p className={styles.hint}>No approved versions yet.</p>}
      <ol className={styles.versionList}>
        {versions.map((v) => (
          <li key={v.version} className={p.versionView === v.version ? styles.versionActive : undefined}>
            <div className={styles.versionHead}>
              <strong>v{v.version}</strong>
              {v.version === live && <span className="ui-chip ui-chip--live">Live</span>}
            </div>
            <div className="ui-muted">
              {formatDateTime(v.approvedAt)} · approved by {userName(v.approvedBy)}
            </div>
            <div>{v.note}</div>
            {v.version !== live && (
              <button className="ui-btn" onClick={() => p.onViewVersion(v.version)}>
                <Icon name="history" /> View
              </button>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
