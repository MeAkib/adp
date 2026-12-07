'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import type { SaveDraftBody } from '@adp/diagram-model';

import { RepoError, errorMessage } from '@/lib/repo';

export type SaveState =
  | { status: 'idle' }
  | { status: 'saving' }
  | { status: 'saved'; at: string }
  /** `retry`: a network problem; it saves again when the connection is back or on the next edit. */
  | { status: 'error'; message: string; retry: boolean };

/**
 * Debounced draft autosave.
 * - Edits within `delay` ms are sent as one save; only the latest draft is sent.
 * - One request at a time, so saves reach the server in order.
 * - `flush()` before a command that needs the saved draft (submit).
 * - A rule error (lost the lock …) stops retrying and calls `onRejected`.
 */
export function useAutosave(
  save: (body: SaveDraftBody) => Promise<{ updatedAt: string }>,
  onRejected: (e: RepoError) => void,
  delay = 800,
) {
  const [state, setState] = useState<SaveState>({ status: 'idle' });
  const pending = useRef<SaveDraftBody | null>(null);
  const running = useRef<Promise<boolean> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveRef = useRef(save);
  saveRef.current = save;
  const rejectedRef = useRef(onRejected);
  rejectedRef.current = onRejected;

  const drain = useCallback(async (): Promise<boolean> => {
    while (pending.current) {
      const body = pending.current;
      pending.current = null;
      setState({ status: 'saving' });
      try {
        const { updatedAt } = await saveRef.current(body);
        if (!pending.current) setState({ status: 'saved', at: updatedAt });
      } catch (e) {
        const retry = e instanceof RepoError && (e.code === 'network' || e.code === 'server');
        if (retry) pending.current ??= body; // keep the newest unsaved draft
        setState({ status: 'error', message: errorMessage(e), retry });
        if (!retry && e instanceof RepoError) rejectedRef.current(e);
        return false;
      }
    }
    return true;
  }, []);

  /** Save now. Resolves true when everything is saved. */
  const flush = useCallback(async (): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (running.current) await running.current;
    if (!pending.current) return true;
    running.current = drain();
    try {
      return await running.current;
    } finally {
      running.current = null;
    }
  }, [drain]);

  const schedule = useCallback(
    (body: SaveDraftBody) => {
      pending.current = body;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), delay);
    },
    [flush, delay],
  );

  /** Drop unsaved edits (discard draft). */
  const cancel = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    pending.current = null;
    setState({ status: 'idle' });
  }, []);

  useEffect(() => {
    // connection back: send what is waiting
    const onOnline = () => void flush();
    // closing the tab with unsaved edits: ask first
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (pending.current || running.current) e.preventDefault();
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('beforeunload', onBeforeUnload);
      // leaving the editor inside the app (no beforeunload): send what is waiting
      if (timer.current) clearTimeout(timer.current);
      if (pending.current && !running.current) void drain();
    };
  }, [flush, drain]);

  return { state, schedule, flush, cancel };
}
