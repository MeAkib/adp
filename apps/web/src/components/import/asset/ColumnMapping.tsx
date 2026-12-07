import { FIELD_LABEL, type ColumnMapping as Mapping, type Sheet, type TargetField } from '@adp/diagram-import';

import shared from '@/components/import/import.module.css';

import styles from './asset-import.module.css';

const TARGETS: TargetField[] = ['id', 'name', 'type', 'location', 'dataClasses', 'attr', 'skip'];

/** Which Excel column feeds which asset field. Auto-mapped first; the user can change any row. */
export function ColumnMapping(p: {
  fileName: string;
  sheets: Sheet[];
  sheetIndex: number;
  onSheet: (index: number) => void;
  header: string[];
  rowCount: number;
  mapping: Mapping[];
  onTarget: (index: number, target: TargetField) => void;
  onAttrKey: (index: number, key: string) => void;
}) {
  const count = (pred: (m: Mapping) => boolean) => p.mapping.filter(pred).length;
  return (
    <section className={shared.card}>
      <header>
        <h2>Column mapping</h2>
        <span className="ui-muted">
          {p.fileName}
          {p.sheets.length > 1 ? (
            <>
              {' · sheet '}
              <select
                className="ui-select"
                style={{ width: 'auto', height: 26 }}
                value={p.sheetIndex}
                onChange={(e) => p.onSheet(Number(e.target.value))}
              >
                {p.sheets.map((s, i) => (
                  <option key={i} value={i}>
                    {s.name}
                  </option>
                ))}
              </select>
            </>
          ) : null}{' '}
          · {p.rowCount} rows · {count((m) => m.status === 'matched')} matched ·{' '}
          {count((m) => m.status === 'suggested')} to check · {count((m) => m.target === 'skip')} not imported
        </span>
      </header>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>Excel column</th>
            <th>Sample value</th>
            <th>Platform field</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {p.mapping.map((m) => (
            <tr key={m.index}>
              <td>
                <strong>{p.header[m.index] || `Column ${m.index + 1}`}</strong>
              </td>
              <td className="ui-mono">{m.sample || '—'}</td>
              <td>
                <div className={styles.mapTarget}>
                  <select
                    className="ui-select"
                    value={m.target}
                    onChange={(e) => p.onTarget(m.index, e.target.value as TargetField)}
                    aria-label={`Field for ${m.header}`}
                  >
                    {TARGETS.map((t) => (
                      <option key={t} value={t}>
                        {t === 'attr' ? 'Custom property' : FIELD_LABEL[t]}
                      </option>
                    ))}
                  </select>
                  {m.target === 'attr' && (
                    <input
                      className="ui-input"
                      value={m.attrKey}
                      aria-label="Property name"
                      onChange={(e) => p.onAttrKey(m.index, e.target.value)}
                    />
                  )}
                </div>
              </td>
              <td>
                {m.status === 'matched' && <span className="ui-chip ui-chip--live">Matched</span>}
                {m.status === 'suggested' && <span className="ui-chip ui-chip--pending">Suggested · check</span>}
                {m.status === 'skip' && <span className="ui-chip">Not imported</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
