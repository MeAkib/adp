'use client';

import { useCallback, useEffect, useState } from 'react';

import { hasPermission, type DelegationInfo } from '@adp/diagram-model';

import { adminApi } from '@/lib/admin-api';
import { errorMessage } from '@/lib/repo';
import { loadSession, useCurrentUser } from '@/lib/session';
import { isAdmin, useDirectory } from '@/lib/users';

import styles from './admin.module.css';

const day = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

/**
 * Leave cover: while you are away, a colleague may review and approve with your rights
 * (only where both of you have access). Admins may set it up for others.
 */
export function CoverPanel() {
  const me = useCurrentUser();
  const people = useDirectory((s) => s.users).filter((u) => u.active);
  const [list, setList] = useState<DelegationInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const now = new Date();
  const [form, setForm] = useState({
    fromUserId: me.id,
    toUserId: '',
    startsAt: localInput(now),
    endsAt: localInput(new Date(now.getTime() + 7 * 86_400_000)),
    reason: '',
  });

  const load = useCallback(async () => {
    try {
      setList(await adminApi.delegations());
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);
  useEffect(() => void load(), [load]);

  const done = (l: DelegationInfo[]) => {
    setList(l);
    void loadSession(); // my own cover rights may have changed
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      done(
        await adminApi.createDelegation({
          fromUserId: form.fromUserId,
          toUserId: form.toUserId,
          startsAt: new Date(form.startsAt).toISOString(),
          endsAt: new Date(form.endsAt).toISOString(),
          reason: form.reason,
        }),
      );
      setForm({ ...form, toUserId: '', reason: '' });
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const canGive = hasPermission(me.role, 'review') || isAdmin(me);
  const reviewers = people.filter((u) => u.role !== 'viewer' && u.role !== 'editor');

  return (
    <>
      {error && <p className={styles.error}>{error}</p>}
      {canGive && (
        <form className={styles.card} onSubmit={(e) => void add(e)}>
          <div className={styles.formBody}>
            <div className={styles.row}>
              {isAdmin(me) ? (
                <label className="ui-field">
                  <span>Who is away</span>
                  <select className="ui-select" value={form.fromUserId} onChange={(e) => setForm({ ...form, fromUserId: e.target.value })}>
                    {reviewers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                        {u.id === me.id ? ' (me)' : ''}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <label className="ui-field">
                  <span>Who is away</span>
                  <input className="ui-input" readOnly value={me.name} />
                </label>
              )}
              <label className="ui-field">
                <span>Covered by</span>
                <select className="ui-select" required value={form.toUserId} onChange={(e) => setForm({ ...form, toUserId: e.target.value })}>
                  <option value="">Choose a colleague…</option>
                  {people
                    .filter((u) => u.id !== form.fromUserId)
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                </select>
              </label>
            </div>
            <div className={styles.row}>
              <label className="ui-field">
                <span>From</span>
                <input className="ui-input" type="datetime-local" required value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} />
              </label>
              <label className="ui-field">
                <span>Until</span>
                <input className="ui-input" type="datetime-local" required value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} />
              </label>
            </div>
            <label className="ui-field">
              <span>Reason (optional)</span>
              <input className="ui-input" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
            </label>
            <button className="ui-btn ui-btn--primary">Add cover</button>
          </div>
        </form>
      )}
      <div className={`${styles.card} ${styles.more}`}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Away</th>
              <th>Covered by</th>
              <th>Period</th>
              <th>Status</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {list?.length === 0 && (
              <tr>
                <td colSpan={5} className={styles.empty}>
                  No leave cover.
                </td>
              </tr>
            )}
            {list?.map((d) => (
              <tr key={d.id}>
                <td>
                  {d.fromName}
                  {d.reason && <small>{d.reason}</small>}
                </td>
                <td>{d.toName}</td>
                <td>
                  {day(d.startsAt)} – {day(d.endsAt)}
                </td>
                <td>
                  <span className={styles.status} data-status={d.active ? 'active' : d.revoked ? 'disabled' : 'invited'}>
                    {d.active ? 'Active' : d.revoked ? 'Ended' : new Date(d.endsAt) < now ? 'Over' : 'Planned'}
                  </span>
                </td>
                <td>
                  {!d.revoked && new Date(d.endsAt) > now && (
                    <button className="ui-btn ui-btn--ghost" onClick={() => void adminApi.revokeDelegation(d.id).then(done, (e) => setError(errorMessage(e)))}>
                      End now
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
