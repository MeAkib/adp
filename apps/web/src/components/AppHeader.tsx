'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { authApi } from '@/lib/auth-api';
import { usesApi } from '@/lib/http';
import { useCurrentUser, useSession } from '@/lib/session';
import { DEMO, ROLE_LABEL, isAdmin } from '@/lib/users';

import styles from './AppHeader.module.css';
import { Icon } from './Icon';
import { Logo } from './Logo';
import { Menu, MenuItem, MenuSeparator } from './ui';

/** Top bar: brand, navigation, and the signed-in user (real session, or the demo user picker). */
export function AppHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const status = useSession((s) => s.status);
  const user = useCurrentUser();
  // the demo user comes from localStorage, so render it only after mount (no hydration mismatch)
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const signedIn = mounted && status === 'signed-in' && !!user.id;
  const nav = [
    { href: '/dashboard', label: 'Dashboard', ready: false },
    { href: '/diagrams', label: 'Diagrams', ready: true },
    { href: '/changes', label: 'Changes', ready: true },
    { href: '/inventory', label: 'Inventory', ready: true },
    ...(signedIn && isAdmin(user) ? [{ href: '/admin', label: 'Admin', ready: true }] : []),
  ];

  return (
    <header className={styles.header}>
      <Link href="/diagrams" className={styles.brand} aria-label="Architecture Platform — diagrams">
        <Logo />
      </Link>

      {signedIn && (
        <nav className={styles.nav} aria-label="Main">
          {nav.map((n) =>
            n.ready ? (
              <Link
                key={n.href}
                href={n.href}
                className={styles.link}
                aria-current={pathname.startsWith(n.href) ? 'page' : undefined}
              >
                {n.label}
              </Link>
            ) : (
              <span key={n.href} className={`${styles.link} ${styles.soon}`} title="Not part of this build">
                {n.label}
              </span>
            ),
          )}
        </nav>
      )}

      <div className={styles.user}>
        {signedIn && usesApi && (
          <Menu
            triggerClassName={styles.userButton}
            label={
              <>
                <span className="ui-avatar">{user.initials}</span>
                <span className={styles.userText}>
                  <span>{user.name}</span>
                  <small>
                    {ROLE_LABEL[user.role]} · {user.grants.map((g) => g.name).join(', ') || 'no locations'}
                  </small>
                </span>
              </>
            }
          >
            <MenuItem onSelect={() => router.push('/account')}>
              <Icon name="user" /> My account
            </MenuItem>
            <MenuSeparator />
            <MenuItem onSelect={() => void authApi.signOut().then(() => router.replace('/sign-in'))}>
              <Icon name="logout" /> Sign out
            </MenuItem>
          </Menu>
        )}
        {signedIn && !usesApi && <DemoUserPicker />}
      </div>
    </header>
  );
}

/** Browser-only demo: switch between demo users (no passwords). */
function DemoUserPicker() {
  const { demoUserId, setDemoUser } = useSession();
  const user = useCurrentUser();
  return (
    <>
      <span className="ui-avatar">{user.initials}</span>
      <label className={styles.switch}>
        <span className={styles.srOnly}>Signed in as (demo)</span>
        <select value={demoUserId} onChange={(e) => setDemoUser(e.target.value)}>
          {DEMO.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name} · {ROLE_LABEL[u.role]}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}
