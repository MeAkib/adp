'use client';

import { useCallback, useEffect, useState } from 'react';

import type { AuditEntry } from '@adp/diagram-model';

import { adminApi } from '@/lib/admin-api';
import { errorMessage } from '@/lib/repo';
import { userName } from '@/lib/users';

import styles from './admin.module.css';

const time = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });

/** Details as short "key: value" text (no big documents). */
const summary = (d: Record<string, unknown>) =>
  Object.entries(d)
    .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
    .join(' · ');

/** Append-only audit log, newest first. Branch admins see their locations only. */
export function AuditTab() {
  const [rows, setRows] = useState<AuditEntry[]>([]);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const more = useCallback(async (before?: number) => {
    try {
      const page = await adminApi.audit({ before });
      setRows((r) => (before ? [...r, ...page] : page));
      setDone(page.length < 100);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);
  useEffect(() => void more(), [more]);

  return (
    <>
      {error && <p className={styles.error}>{error}</p>}
      <div className={`${styles.card} ${styles.more}`}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>When</th>
              <th>Who</th>
              <th>What</th>
              <th>On</th>
              <th>Location</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{time(r.at)}</td>
                <td>
                  {r.actorName ?? 'System'}
                  {r.onBehalfOf && <small>for {userName(r.onBehalfOf)}</small>}
                </td>
                <td className="ui-mono">{r.action}</td>
                <td>{r.entityName ?? <span className="ui-muted">{r.entityType}</span>}</td>
                <td>{r.location ?? '—'}</td>
                <td>
                  <small>{summary(r.details)}</small>
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={6} className={styles.empty}>
                  Nothing yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {!done && rows.length > 0 && (
        <button className={`ui-btn ${styles.more}`} onClick={() => void more(rows.at(-1)?.id)}>
          Load older
        </button>
      )}
    </>
  );
}
