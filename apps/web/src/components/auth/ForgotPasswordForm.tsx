'use client';

import Link from 'next/link';
import { useState } from 'react';

import { authApi } from '@/lib/auth-api';
import { errorMessage } from '@/lib/repo';

import styles from './auth.module.css';
import { AuthCard, FormError } from './AuthCard';

/** Always says "check your email" — it never tells whether an account exists. */
export function ForgotPasswordForm() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await authApi.forgotPassword(email);
      setSent(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard title="Reset your password" lead="We will email you a link to choose a new password.">
      {sent ? (
        <p className={styles.ok} role="status">
          If an account exists for {email}, a link is on its way. It works once and expires soon. No email? Ask your
          administrator for a new link.
        </p>
      ) : (
        <form className={styles.form} onSubmit={(e) => void submit(e)}>
          <FormError message={error} />
          <label className="ui-field">
            <span>Email</span>
            <input className="ui-input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <button className={`ui-btn ui-btn--primary ${styles.submit}`} disabled={busy}>
            Send link
          </button>
        </form>
      )}
      <div className={styles.foot}>
        <Link href="/sign-in">Back to sign in</Link>
      </div>
    </AuthCard>
  );
}
