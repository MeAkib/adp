'use client';

import { useState } from 'react';

import type { AssetCheck, RowResult } from '@adp/diagram-import';
import { shapeInfo } from '@adp/diagram-model';

import shared from '@/components/import/import.module.css';

import styles from './asset-import.module.css';

type Filter = 'all' | 'new' | 'update' | 'unchanged' | 'warning' | 'error';
/** Rendering thousands of rows freezes the page; filters narrow the list instead. */
const ROW_LIMIT = 300;

const STATUS_CHIP: Record<RowResult['status'], [string, string]> = {
  new: ['ui-chip ui-chip--live', 'New'],
  update: ['ui-chip ui-chip--pending', 'Update'],
  unchanged: ['ui-chip', 'No change'],
  error: ['ui-chip ui-chip--returned', 'Error'],
};

/** Every checked row with its status and what will change, filterable by status. */
export function RowsTable({ check }: { check: AssetCheck }) {
  const [filter, setFilter] = useState<Filter>('all');
  const rows = check.rows.filter((r) => {
    if (filter === 'all') return true;
    if (filter === 'warning') return r.status !== 'error' && r.warnings.length > 0;
    return r.status === filter;
  });
  const filters: [Filter, string][] = [
    ['all', `All ${check.rows.length}`],
    ['new', `New ${check.counts.new}`],
    ['update', `Updates ${check.counts.update}`],
    ['unchanged', `No change ${check.counts.unchanged}`],
    ['warning', `Warnings ${check.counts.warning}`],
    ['error', `Errors ${check.counts.error}`],
  ];

  return (
    <section className={shared.card} style={{ marginTop: 14 }}>
      <header>
        <h2>Rows</h2>
        <div className={styles.filters} role="group" aria-label="Filter rows">
          {filters.map(([f, label]) => (
            <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {label}
            </button>
          ))}
        </div>
      </header>
      <div className={styles.rowScroll}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Row</th>
              <th>Status</th>
              <th>Asset</th>
              <th>Changes and messages</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, ROW_LIMIT).map((r) => (
              <tr key={r.rowNumber}>
                <td className="ui-mono">{r.rowNumber}</td>
                <td>
                  <span className={STATUS_CHIP[r.status][0]}>{STATUS_CHIP[r.status][1]}</span>
                </td>
                <td>
                  <span className="ui-mono">{r.assetId || '—'}</span>
                  {r.asset && <div className="ui-muted">{r.asset.name}</div>}
                </td>
                <td className={styles.changes}>
                  {r.errors.map((e) => (
                    <span key={e} className={styles.msgErr}>
                      {e}
                    </span>
                  ))}
                  {r.warnings.map((w) => (
                    <span key={w} className={styles.msgWarn}>
                      {w}
                    </span>
                  ))}
                  {r.changes.map((c) => (
                    <span key={c.field}>
                      {c.field}: {c.from} → {c.to}
                    </span>
                  ))}
                  {r.status === 'new' && r.asset && (
                    <span>
                      New asset · {shapeInfo(r.asset.type).label} · {r.asset.location}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length > ROW_LIMIT && (
          <p className={shared.empty}>
            Showing the first {ROW_LIMIT} of {rows.length} rows. Use the filters to narrow down.
          </p>
        )}
      </div>
    </section>
  );
}
