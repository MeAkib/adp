'use client';

import { useState } from 'react';

import { hasPermission } from '@adp/diagram-model';

import styles from '@/components/admin/admin.module.css';
import { CoverPanel } from '@/components/admin/CoverPanel';
import { useLocations } from '@/components/locations/useLocations';
import { authApi } from '@/lib/auth-api';
import { usesApi } from '@/lib/http';
import { errorMessage } from '@/lib/repo';
import { useCurrentUser } from '@/lib/session';
import { ROLE_LABEL } from '@/lib/users';

/** My account: who I am, where I have access, my password, and my leave cover. */
export function AccountPage() {
  const me = useCurrentUser();
  const { label } = useLocations();
  const [form, setForm] = useState({ current: '', password: '', confirm: '' });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const change = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.password !== form.confirm) return setMsg({ ok: false, text: 'The two new passwords are not the same.' });
    try {
      await authApi.changePassword(form.current, form.password);
      setForm({ current: '', password: '', confirm: '' });
      setMsg({ ok: true, text: 'Password changed. Other devices were signed out.' });
    } catch (err) {
      setMsg({ ok: false, text: errorMessage(err) });
    }
  };

  return (
    <main className={styles.page}>
      <div className={styles.head}>
        <div>
          <h1>{me.name}</h1>
          <p className="ui-muted">
            {me.email} · {ROLE_LABEL[me.role]}
          </p>
        </div>
      </div>

      <h2>Where you have access</h2>
      <div className={styles.chips}>
        {me.grants.map((g) => (
          <span key={g.locationId} className="ui-chip">
            {label(g.path) || g.name}
          </span>
        ))}
        {!usesApi && <span className="ui-muted">Browser-only demo user.</span>}
      </div>
      <p className={styles.note}>Access to a location includes every location below it. Ask an admin to change it.</p>

      {usesApi && (
        <>
          <h2>Password</h2>
          <form className={`${styles.card} ${styles.formBody}`} onSubmit={(e) => void change(e)}>
            {msg && <p className={msg.ok ? styles.note : styles.error}>{msg.text}</p>}
            <input type="hidden" autoComplete="username" value={me.email} readOnly />
            <div className={styles.row}>
              <label className="ui-field">
                <span>Current password</span>
                <input className="ui-input" type="password" autoComplete="current-password" required value={form.current} onChange={(e) => setForm({ ...form, current: e.target.value })} />
              </label>
              <span />
              <label className="ui-field">
                <span>New password (10+ characters)</span>
                <input className="ui-input" type="password" autoComplete="new-password" minLength={10} required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
              </label>
              <label className="ui-field">
                <span>Repeat new password</span>
                <input className="ui-input" type="password" autoComplete="new-password" minLength={10} required value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} />
              </label>
            </div>
            <button className="ui-btn ui-btn--primary">Change password</button>
          </form>

          {hasPermission(me.role, 'review') && (
            <>
              <h2 className={styles.more}>Leave cover</h2>
              <p className={styles.note}>
                Going on leave? Let a colleague review and approve changes for you while you are away. They act under their
                own name; the audit log shows it was on your behalf.
              </p>
              <CoverPanel />
            </>
          )}
        </>
      )}
    </main>
  );
}
