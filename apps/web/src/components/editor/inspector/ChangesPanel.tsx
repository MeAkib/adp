import { summarize, type Change, type DiagramDoc, type DiffResult } from '@adp/diagram-model';

import { liveVersion, type DiagramRecord } from '@/lib/repo';
import { userName } from '@/lib/users';

import styles from './inspector.module.css';

import type { OnSelect } from './types';

const KIND_LABEL: Record<Change['kind'], string> = { added: 'Added', modified: 'Changed', removed: 'Removed' };

/** Draft vs live, from the one shared diff. Clicking a change selects it on the canvas. */
export function ChangesPanel(p: {
  record: DiagramRecord;
  doc: DiagramDoc;
  diff: DiffResult | null;
  onSelect: OnSelect;
}) {
  const { diff, record } = p;
  if (!diff) {
    return <p className={styles.hint}>No draft. Changes appear here when someone edits this diagram.</p>;
  }
  const select = (c: Change) => {
    if (c.target === 'asset') {
      const s = p.doc.shapes.find((x) => x.assetId === c.id);
      if (s) p.onSelect({ kind: 'shape', id: s.id });
    } else p.onSelect({ kind: c.target === 'shape' ? 'shape' : 'connector', id: c.id });
  };
  return (
    <div>
      <p className={styles.summary}>
        Draft vs live v{liveVersion(record) || 0}: <strong>{summarize(diff)}</strong>
      </p>
      {record.change && (
        <div className={styles.crBox}>
          <div>
            <strong>{record.change.label}</strong> · {userName(record.change.submittedBy)}
          </div>
          <p>{record.change.note}</p>
        </div>
      )}
      <ul className={styles.changeList}>
        {diff.changes.map((c) => (
          <li key={`${c.target}-${c.id}`}>
            <button className={styles.changeItem} onClick={() => select(c)}>
              <span className={`${styles.kind} ${styles[`kind_${c.kind}`]}`}>{KIND_LABEL[c.kind]}</span>
              <span className={styles.changeText}>
                <span>
                  {c.target === 'connector' ? 'Connection ' : c.target === 'asset' ? 'Asset ' : ''}
                  {c.title}
                </span>
                {c.fields.map((f) => (
                  <span key={f.field} className="ui-muted">
                    {f.field}: {f.from} → {f.to}
                  </span>
                ))}
              </span>
            </button>
          </li>
        ))}
        {diff.changes.length === 0 && <li className={styles.hint}>The draft is the same as live.</li>}
      </ul>
    </div>
  );
}
