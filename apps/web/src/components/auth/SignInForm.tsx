'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import { authApi } from '@/lib/auth-api';
import { usesApi } from '@/lib/http';
import { errorMessage } from '@/lib/repo';
import { useSession } from '@/lib/session';

import styles from './auth.module.css';
import { AuthCard, FormError } from './AuthCard';

/** Only go back to pages of this app (no open redirect). */
const safeNext = (next: string | null) => (next && next.startsWith('/') && !next.startsWith('//') ? next : '/diagrams');

export function SignInForm() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get('next'));
  const status = useSession((s) => s.status);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (usesApi && status === 'signed-in') router.replace(next);
  }, [status, next, router]);

  if (!usesApi) {
    return (
      <AuthCard title="Browser-only demo" lead="There is no sign-in in this mode. Pick a demo user in the header.">
        <Link href="/diagrams" className={`ui-btn ui-btn--primary ${styles.submit}`}>
          Open diagrams
        </Link>
      </AuthCard>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await authApi.signIn(email, password);
      router.replace(next);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <AuthCard title="Sign in" lead="Architecture Diagramming Platform">
      <form className={styles.form} onSubmit={(e) => void submit(e)}>
        <FormError message={error} />
        <label className="ui-field">
          <span>Email</span>
          <input
            className="ui-input"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="ui-field">
          <span>Password</span>
          <input
            className="ui-input"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <button className={`ui-btn ui-btn--primary ${styles.submit}`} disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
      <div className={styles.foot}>
        <Link href="/forgot-password">Forgot your password?</Link>
      </div>
      {process.env.NODE_ENV !== 'production' && (
        <p className={styles.demo}>
          Development: after <code>pnpm db:seed</code> sign in as <code>admin@example.com</code> (head office),{' '}
          <code>priya@example.com</code> (Australia admin), <code>akib@example.com</code> (Manila editor) … with the
          password <code>demo-password</code>.
        </p>
      )}
    </AuthCard>
  );
}
