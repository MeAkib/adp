'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import { authApi } from '@/lib/auth-api';
import { errorMessage } from '@/lib/repo';

import styles from './auth.module.css';
import { AuthCard, FormError } from './AuthCard';

/** Invite and password-reset links land here: choose a password, then you are signed in. */
export function SetPasswordForm() {
  const router = useRouter();
  const token = useSearchParams().get('token') ?? '';
  const [info, setInfo] = useState<{ purpose: 'invite' | 'reset'; name: string; email: string } | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    authApi
      .checkToken(token)
      .then(setInfo)
      .catch((e) => setLinkError(errorMessage(e)));
  }, [token]);

  if (linkError) {
    return (
      <AuthCard title="This link does not work" lead={linkError}>
        <div className={styles.foot}>
          <Link href="/forgot-password">Get a new link</Link>
          <Link href="/sign-in">Sign in</Link>
        </div>
      </AuthCard>
    );
  }
  if (!info) return <AuthCard title="Checking your link…">{null}</AuthCard>;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirm) return setError('The two passwords are not the same.');
    setBusy(true);
    setError(null);
    try {
      await authApi.setPassword(token, password);
      router.replace('/diagrams');
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <AuthCard
      title={info.purpose === 'invite' ? `Welcome, ${info.name}` : 'Choose a new password'}
      lead={<>Set a password for {info.email}. Use at least 10 characters; a short sentence works well.</>}
    >
      <form className={styles.form} onSubmit={(e) => void submit(e)}>
        <FormError message={error} />
        {/* lets password managers save the right account */}
        <input type="hidden" autoComplete="username" value={info.email} readOnly />
        <label className="ui-field">
          <span>New password</span>
          <input
            className="ui-input"
            type="password"
            autoComplete="new-password"
            minLength={10}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <label className="ui-field">
          <span>Repeat it</span>
          <input
            className="ui-input"
            type="password"
            autoComplete="new-password"
            minLength={10}
            required
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </label>
        <button className={`ui-btn ui-btn--primary ${styles.submit}`} disabled={busy}>
          {busy ? 'Saving…' : 'Set password and sign in'}
        </button>
      </form>
    </AuthCard>
  );
}
