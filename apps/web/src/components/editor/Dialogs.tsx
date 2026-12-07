'use client';

import { useState } from 'react';

import { summarize, type DiffResult, type DocIssue } from '@adp/diagram-model';

import { Dialog, DialogClose, DialogFooter } from '@/components/ui';

import styles from './Dialogs.module.css';

interface OpenProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface SubmitProps extends OpenProps {
  diff: DiffResult | null;
  errors: DocIssue[];
  onSubmit: (note: string) => void;
}

export function SubmitDialog({ open, onOpenChange, diff, errors, onSubmit }: SubmitProps) {
  const [note, setNote] = useState('');
  const empty = !diff || diff.changes.length === 0;
  const blocked = empty || errors.length > 0 || !note.trim();
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Submit for review"
      description={`${diff ? summarize(diff) : 'No changes'}. A reviewer will approve or return it. You cannot edit while it is pending.`}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (blocked) return;
          onSubmit(note.trim());
          setNote('');
          onOpenChange(false);
        }}
      >
        {errors.length > 0 && (
          <ul className={styles.dialogErrors}>
            {errors.map((e, i) => (
              <li key={i}>{e.message}</li>
            ))}
          </ul>
        )}
        <label className="ui-field">
          <span>What changed and why</span>
          <textarea
            className="ui-textarea"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            required
            maxLength={1000}
            placeholder="e.g. Add VM-APP-02 for billing traffic."
          />
        </label>
        <DialogFooter>
          <DialogClose>Cancel</DialogClose>
          <button type="submit" className="ui-btn ui-btn--primary" disabled={blocked}>
            Submit
          </button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}

export function ReturnDialog({ open, onOpenChange, onReturn }: OpenProps & { onReturn: (comment: string) => void }) {
  const [comment, setComment] = useState('');
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Return change"
      description="The author gets the draft back with your comment."
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!comment.trim()) return;
          onReturn(comment.trim());
          setComment('');
          onOpenChange(false);
        }}
      >
        <label className="ui-field">
          <span>Comment for the author</span>
          <textarea
            className="ui-textarea"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            required
            maxLength={1000}
          />
        </label>
        <DialogFooter>
          <DialogClose>Cancel</DialogClose>
          <button type="submit" className="ui-btn ui-btn--primary" disabled={!comment.trim()}>
            Return to author
          </button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}
