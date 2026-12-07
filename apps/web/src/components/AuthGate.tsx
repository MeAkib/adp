'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';

import { usesApi } from '@/lib/http';
import { loadSession, useSession } from '@/lib/session';

import styles from './AuthGate.module.css';

/** Pages anyone may open without a session. */
const PUBLIC = ['/sign-in', '/set-password', '/forgot-password'];
export const isPublicPath = (p: string) => PUBLIC.some((x) => p === x || p.startsWith(`${x}/`));

/**
 * API mode: asks the server who is signed in, and sends signed-out users to /sign-in
 * (back to the page they wanted afterwards). The server still checks every request;
 * this only decides what to show. Browser-only demo: always "signed in" as the picked demo user.
 */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const status = useSession((s) => s.status);
  const pathname = usePathname();
  const router = useRouter();
  const isPublic = isPublicPath(pathname);

  useEffect(() => {
    if (usesApi && status === 'unknown') void loadSession();
  }, [status]);

  useEffect(() => {
    if (usesApi && status === 'signed-out' && !isPublic) {
      router.replace(`/sign-in?next=${encodeURIComponent(pathname)}`);
    }
  }, [status, isPublic, pathname, router]);

  if (!usesApi || isPublic || status === 'signed-in') return <>{children}</>;
  return (
    <div className={styles.wait} role="status">
      {status === 'unknown' ? 'Loading…' : 'Signing you in…'}
    </div>
  );
}
