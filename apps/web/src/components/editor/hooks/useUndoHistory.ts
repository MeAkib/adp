'use client';

import { useCallback, useState } from 'react';

import type { DiagramDoc } from '@adp/diagram-model';

/** Undo/redo as whole-document snapshots. The caller applies the document it gets back. */
export function useUndoHistory(limit = 100) {
  const [stack, setStack] = useState<{ past: DiagramDoc[]; future: DiagramDoc[] }>({ past: [], future: [] });

  /** Remember the document before an edit. A new edit clears redo. */
  const record = useCallback(
    (previous: DiagramDoc) => setStack((s) => ({ past: [...s.past, previous].slice(-limit), future: [] })),
    [limit],
  );

  /** Step back from `current`; returns the document to show, or null. */
  const undo = useCallback(
    (current: DiagramDoc): DiagramDoc | null => {
      const previous = stack.past.at(-1);
      if (!previous) return null;
      setStack({ past: stack.past.slice(0, -1), future: [current, ...stack.future] });
      return previous;
    },
    [stack],
  );

  /** Step forward from `current`; returns the document to show, or null. */
  const redo = useCallback(
    (current: DiagramDoc): DiagramDoc | null => {
      const [next, ...rest] = stack.future;
      if (!next) return null;
      setStack({ past: [...stack.past, current], future: rest });
      return next;
    },
    [stack],
  );

  const reset = useCallback(() => setStack({ past: [], future: [] }), []);

  return { canUndo: stack.past.length > 0, canRedo: stack.future.length > 0, record, undo, redo, reset };
}
