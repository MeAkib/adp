'use client';

import { Dialog as BaseDialog } from '@base-ui/react/dialog';

import styles from './Dialog.module.css';

import type { ReactNode } from 'react';


interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
}

/**
 * Modal dialog (Base UI). Traps focus, closes on Esc and backdrop click, locks
 * page scroll, and returns focus to the element that opened it.
 * Put the buttons in `<DialogFooter>`; use `<DialogClose>` for Cancel.
 */
export function Dialog({ open, onOpenChange, title, description, children }: DialogProps) {
  return (
    <BaseDialog.Root open={open} onOpenChange={(o) => onOpenChange(o)}>
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className={styles.backdrop} />
        <BaseDialog.Popup className={styles.popup}>
          <BaseDialog.Title className={styles.title}>{title}</BaseDialog.Title>
          {description && <BaseDialog.Description className={styles.description}>{description}</BaseDialog.Description>}
          {children}
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}

export function DialogFooter({ children }: { children: ReactNode }) {
  return <footer className={styles.footer}>{children}</footer>;
}

export function DialogClose({ children }: { children: ReactNode }) {
  return <BaseDialog.Close className="ui-btn">{children}</BaseDialog.Close>;
}
