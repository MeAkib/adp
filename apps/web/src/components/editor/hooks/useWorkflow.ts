'use client';

import { useState } from 'react';

import { errorMessage, repo, type DiagramRecord } from '@/lib/repo';

interface WorkflowDeps {
  id: string;
  /** Saves pending edits; resolves false if they could not be saved. */
  flush: () => Promise<boolean>;
  /** Drops unsaved edits (discard). */
  cancelAutosave: () => void;
  show: (record: DiagramRecord) => void;
  load: () => Promise<void>;
  setError: (message: string | null) => void;
  /** Called after commands that start or end a draft. */
  resetUndo: () => void;
  /** Leave compare / version view. */
  resetView: () => void;
  /** Force a canvas reload (restore). */
  reloadCanvas: () => void;
  /** Approval changes asset attributes. */
  reloadAssets: () => Promise<void>;
}

/**
 * Workflow commands (edit, discard, submit, withdraw, approve, return, restore).
 * The repository decides; this shows the record it returns, or the error and the
 * server's current state.
 */
export function useWorkflow(d: WorkflowDeps) {
  const [busy, setBusy] = useState(false);

  /** Run a command. On a rule error, show it and reload what the server has. */
  const run = async (fn: () => Promise<DiagramRecord>, opt: { flush: boolean }) => {
    setBusy(true);
    d.setError(null);
    try {
      if (opt.flush && !(await d.flush())) throw new Error('Your latest edits are not saved yet. Try again.');
      d.show(await fn());
      return true;
    } catch (e) {
      d.setError(e instanceof Error && !('code' in e) ? e.message : errorMessage(e));
      void d.load();
      return false;
    } finally {
      setBusy(false);
    }
  };

  return {
    busy,

    async startEdit() {
      if (await run(() => repo.startEdit(d.id), { flush: false })) d.resetUndo();
    },

    async discardDraft() {
      if (!window.confirm('Discard your draft? This cannot be undone.')) return;
      d.cancelAutosave();
      if (await run(() => repo.discardDraft(d.id), { flush: false })) {
        d.resetUndo();
        d.resetView();
      }
    },

    /** Saves pending edits first: the server submits what it has. */
    async submit(note: string) {
      if (await run(() => repo.submit(d.id, note), { flush: true })) d.resetView();
    },

    async withdraw() {
      await run(() => repo.withdraw(d.id), { flush: false });
    },

    async approve() {
      if (await run(() => repo.approve(d.id), { flush: false })) await d.reloadAssets();
    },

    async returnChange(comment: string) {
      await run(() => repo.returnChange(d.id, comment), { flush: false });
    },

    async restore(version: number) {
      if (await run(() => repo.restore(d.id, version), { flush: false })) {
        d.resetView();
        d.resetUndo();
        d.reloadCanvas();
      }
    },
  };
}

export type Workflow = ReturnType<typeof useWorkflow>;
