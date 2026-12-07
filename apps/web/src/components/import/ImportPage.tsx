import Link from 'next/link';

import { Icon } from '@/components/Icon';

import styles from './import.module.css';

import type { ReactNode } from 'react';

/** Page frame shared by the import screens: back link, title, content. `wide` for review steps. */
export function ImportPage(p: {
  title: string;
  back?: { href: string; label: string };
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <main className={`${styles.page} ${p.wide ? styles.wide : ''}`}>
      {p.back && (
        <Link href={p.back.href} className={styles.back}>
          <Icon name="back" /> {p.back.label}
        </Link>
      )}
      <h1>{p.title}</h1>
      {p.children}
    </main>
  );
}

/** Shown instead of an import screen when the current user may not use it. */
export function ImportBlocked({ title, message, children }: { title: string; message: string; children?: ReactNode }) {
  return (
    <ImportPage title={title}>
      <p className="ui-muted">{message}</p>
      {children}
    </ImportPage>
  );
}
