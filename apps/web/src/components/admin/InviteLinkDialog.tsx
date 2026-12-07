'use client';

import { useState } from 'react';

import { Dialog, DialogClose, DialogFooter } from '@/components/ui';

import styles from './admin.module.css';

/** No mail server: show the one-time link so the admin can send it another way (chat, phone). */
export function InviteLinkDialog({ link, onClose }: { link: string | null; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <Dialog
      open={!!link}
      onOpenChange={(o) => !o && onClose()}
      title="Send this link to the user"
      description="No mail server is set up, so the email was not sent. The link works once and then expires."
    >
      <div className={styles.link}>
        <input className="ui-input ui-mono" readOnly value={link ?? ''} aria-label="One-time link" />
        <button
          className="ui-btn"
          onClick={() => void navigator.clipboard.writeText(link ?? '').then(() => setCopied(true))}
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <DialogFooter>
        <DialogClose>Done</DialogClose>
      </DialogFooter>
    </Dialog>
  );
}
