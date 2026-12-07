'use client';

import { Menu as BaseMenu } from '@base-ui/react/menu';

import styles from './Menu.module.css';

import type { ReactNode } from 'react';


interface MenuProps {
  /** Content of the trigger button (icon + text). */
  label: ReactNode;
  children: ReactNode;
  /** Extra classes for the trigger. It already has `ui-btn`. */
  triggerClassName?: string;
  align?: 'start' | 'center' | 'end';
  disabled?: boolean;
}

/**
 * Drop-down menu (Base UI). Gives keyboard support for free: arrow keys, Home/End,
 * type-ahead, Esc and outside click close it, and focus goes back to the trigger.
 */
export function Menu({ label, children, triggerClassName = '', align = 'end', disabled }: MenuProps) {
  return (
    <BaseMenu.Root>
      <BaseMenu.Trigger className={`ui-btn ${styles.trigger} ${triggerClassName}`} disabled={disabled}>
        {label}
      </BaseMenu.Trigger>
      <BaseMenu.Portal>
        <BaseMenu.Positioner className={styles.positioner} sideOffset={4} align={align}>
          <BaseMenu.Popup className={styles.popup}>{children}</BaseMenu.Popup>
        </BaseMenu.Positioner>
      </BaseMenu.Portal>
    </BaseMenu.Root>
  );
}

export function MenuItem({
  onSelect,
  disabled,
  children,
}: {
  onSelect: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <BaseMenu.Item className={styles.item} onClick={onSelect} disabled={disabled}>
      {children}
    </BaseMenu.Item>
  );
}

export function MenuSeparator() {
  return <BaseMenu.Separator className={styles.separator} />;
}
