'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';

import styles from '@/components/admin/admin.module.css';
import { useLocations } from '@/components/locations/useLocations';
import { reviewRightsFor } from '@/lib/mode';
import { errorMessage, repo, type DiagramSummary } from '@/lib/repo';
import { useCurrentUser } from '@/lib/session';
import { userName } from '@/lib/users';

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/**
 * Task inbox (BRD): changes waiting for ME (scope, role, four-eyes, leave cover — the same
 * policy the server enforces), my own open changes, and other pending changes in my locations.
 */
export function ChangesPage() {
  const me = useCurrentUser();
  const { label } = useLocations();
  const [list, setList] = useState<DiagramSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setList(await repo.list());
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);
  useEffect(() => void load(), [load, me.id]);

  const groups = useMemo(() => {
    const open = (list ?? []).filter((d) => d.change);
    const forMe = open.filter((d) => reviewRightsFor(d, me)?.canApprove);
    const mine = open.filter((d) => d.change?.submittedBy === me.id);
    const other = open.filter((d) => !forMe.includes(d) && !mine.includes(d) && d.change?.status === 'pending');
    return [
      { title: 'Waiting for you', rows: forMe, empty: 'Nothing to review.' },
      { title: 'Your changes', rows: mine, empty: 'You have no open changes.' },
      { title: 'Other pending changes in your locations', rows: other, empty: 'None.' },
    ];
  }, [list, me]);

  return (
    <main className={styles.page}>
      <div className={styles.head}>
        <div>
          <h1>Changes</h1>
          <p className="ui-muted">Change requests in your locations.</p>
        </div>
      </div>
      {error && <p className={styles.error}>{error}</p>}
      {groups.map((g) => (
        <section key={g.title} className={styles.more}>
          <h2>{g.title}</h2>
          <div className={styles.card}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Change</th>
                  <th>Diagram</th>
                  <th>Location</th>
                  <th>Author</th>
                  <th>Submitted</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {list === null && (
                  <tr>
                    <td colSpan={6} className={styles.empty}>
                      Loading…
                    </td>
                  </tr>
                )}
                {list !== null && !g.rows.length && (
                  <tr>
                    <td colSpan={6} className={styles.empty}>
                      {g.empty}
                    </td>
                  </tr>
                )}
                {g.rows.map((d) => {
                  const c = d.change;
                  if (!c) return null;
                  const r = reviewRightsFor(d, me);
                  return (
                    <tr key={d.id}>
                      <td className="ui-mono">{c.label}</td>
                      <td>
                        <Link href={`/diagrams/${d.id}`}>{d.name}</Link>
                        <small>{c.note}</small>
                      </td>
                      <td>{label(d.locationPath) || d.location}</td>
                      <td>{userName(c.submittedBy)}</td>
                      <td>{when(c.submittedAt)}</td>
                      <td>
                        {c.status === 'returned'
                          ? 'Returned to author'
                          : c.steps === 2
                            ? c.stage === 'review'
                              ? 'Step 1 of 2: review'
                              : `Step 2 of 2: final approval (reviewed by ${userName(c.reviewedBy)})`
                            : 'Waiting for review'}
                        {r?.onBehalfOf && <small>You cover {userName(r.onBehalfOf)}</small>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </main>
  );
}
