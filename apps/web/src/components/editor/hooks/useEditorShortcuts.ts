'use client';

import { useEffect } from 'react';

import type { DiagramEngine } from '@adp/diagram-engine';

import { isTypingTarget } from '@/lib/browser';

/** Delete, undo (Ctrl/⌘+Z), redo (Ctrl/⌘+Shift+Z, Ctrl+Y), Esc to clear the selection. Ignored while typing. */
export function useEditorShortcuts(o: {
  engine: DiagramEngine | null;
  editable: boolean;
  undo: () => void;
  redo: () => void;
}) {
  const { engine, editable, undo, redo } = o;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const mod = e.ctrlKey || e.metaKey;
      if (editable && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        engine?.removeSelected();
      } else if (editable && mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (editable && mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      } else if (e.key === 'Escape') {
        engine?.select(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editable, engine, undo, redo]);
}
