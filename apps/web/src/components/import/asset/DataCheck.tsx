import { issuesCsv, type AssetCheck } from '@adp/diagram-import';

import { Icon } from '@/components/Icon';
import shared from '@/components/import/import.module.css';
import { downloadBlob } from '@/lib/browser';

import styles from './asset-import.module.css';

/** Totals (ready / warnings / errors) and grouped issues, with a CSV of every issue. */
export function DataCheck({ check }: { check: AssetCheck }) {
  const ready = check.rows.filter((r) => r.status !== 'error' && !r.warnings.length).length;
  return (
    <div className={styles.checkGrid}>
      <section className={shared.card}>
        <header>
          <h2>Data check</h2>
        </header>
        <div className={styles.counts}>
          <div className={`${styles.count} ${styles.countOk}`}>
            <strong>{ready}</strong>
            <span>Ready</span>
          </div>
          <div className={`${styles.count} ${styles.countWarn}`}>
            <strong>{check.counts.warning}</strong>
            <span>Warnings</span>
          </div>
          <div className={`${styles.count} ${styles.countErr}`}>
            <strong>{check.counts.error}</strong>
            <span>Errors</span>
          </div>
        </div>
        <ul className={styles.summary}>
          <li>{check.counts.update} existing assets will be updated, matched by asset ID.</li>
          <li>{check.counts.new} new assets will be created.</li>
          <li>{check.counts.unchanged} rows match the inventory already (no change).</li>
          <li>Warning rows import. Error rows do not.</li>
        </ul>
      </section>
      <section className={shared.card}>
        <header>
          <h2>Issues</h2>
          {check.issues.length > 0 && (
            <button
              className="ui-btn"
              onClick={() => downloadBlob(new Blob([issuesCsv(check)], { type: 'text/csv' }), 'import-issues.csv')}
            >
              <Icon name="download" /> Download issue list
            </button>
          )}
        </header>
        {check.issues.length === 0 ? (
          <p className={shared.empty}>No issues found.</p>
        ) : (
          <ul className={styles.issues}>
            {check.issues.map((g) => (
              <li key={`${g.level}${g.message}`} className={g.level === 'error' ? styles.issueErr : styles.issueWarn}>
                <span>{g.message}</span>
                <strong>
                  {g.rows.length} {g.level === 'error' ? 'error' : 'warning'}
                  {g.rows.length > 1 ? 's' : ''}
                </strong>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
