'use client';

import { Tabs as BaseTabs } from '@base-ui/react/tabs';

import styles from './Tabs.module.css';

import type { ReactNode } from 'react';


/**
 * Tabs (Base UI). Arrow keys move between tabs; each panel is linked to its tab
 * for screen readers. Hidden panels are unmounted (same as conditional rendering).
 *
 * The root uses `display: contents`, so tabs and panels lay out as children of
 * the parent (e.g. a flex column side panel).
 */
export function Tabs<T extends string>({
  value,
  onValueChange,
  children,
}: {
  value: T;
  onValueChange: (value: T) => void;
  children: ReactNode;
}) {
  return (
    <BaseTabs.Root className={styles.root} value={value} onValueChange={(v) => onValueChange(v as T)}>
      {children}
    </BaseTabs.Root>
  );
}

export function TabList({ label, children }: { label: string; children: ReactNode }) {
  return (
    <BaseTabs.List className={styles.list} aria-label={label}>
      {children}
      <BaseTabs.Indicator className={styles.indicator} />
    </BaseTabs.List>
  );
}

export function Tab({ value, children }: { value: string; children: ReactNode }) {
  return (
    <BaseTabs.Tab className={styles.tab} value={value}>
      {children}
    </BaseTabs.Tab>
  );
}

export function TabPanel({ value, className, children }: { value: string; className?: string; children: ReactNode }) {
  return (
    <BaseTabs.Panel className={`${styles.panel} ${className ?? ''}`} value={value}>
      {children}
    </BaseTabs.Panel>
  );
}
