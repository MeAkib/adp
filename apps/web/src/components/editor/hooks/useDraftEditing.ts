'use client';

import { useCallback, type MutableRefObject } from 'react';

import type { DiagramEngine } from '@adp/diagram-engine';
import type { Asset, DiagramDoc } from '@adp/diagram-model';

import { computeMode, isEditable, type UiState } from '@/lib/mode';
import { repo, type DiagramRecord, type DraftInfo } from '@/lib/repo';
import type { User } from '@/lib/users';

import { useAutosave } from './useAutosave';
import { useUndoHistory } from './useUndoHistory';

const same = (a: DiagramDoc, b: DiagramDoc) => JSON.stringify(a) === JSON.stringify(b);

interface Deps {
  id: string;
  recordRef: MutableRefObject<DiagramRecord | null | undefined>;
  show: (record: DiagramRecord) => void;
  load: () => Promise<void>;
  setError: (message: string) => void;
  engine: DiagramEngine | null;
  user: User;
  ui: UiState;
  assetById: Map<string, Asset>;
  clearSelection: () => void;
}

/**
 * Editing the draft: every change shows at once and is autosaved in the background;
 * undo/redo work on document snapshots; asset attribute edits go into the draft.
 */
export function useDraftEditing(d: Deps) {
  const { recordRef, show, engine } = d;
  const history = useUndoHistory();

  const autosave = useAutosave(
    (body) => repo.saveDraft(d.id, body),
    (e) => {
      // lost the lock, or the change moved on: show the truth from the server
      d.setError(e.message);
      void d.load();
    },
  );

  /** Local edit: update the screen now, save in the background. */
  const changeDraft = useCallback(
    (patch: Partial<Pick<DraftInfo, 'doc' | 'assetEdits'>>) => {
      const r = recordRef.current;
      if (!r?.draft) return;
      const next = { ...r.draft, ...patch };
      show({ ...r, draft: next });
      autosave.schedule({ doc: next.doc, assetEdits: next.assetEdits });
    },
    [recordRef, show, autosave.schedule],
  );

  /** The engine reports a changed document (the user drew something). */
  const onDocChange = useCallback(
    (doc: DiagramDoc) => {
      const r = recordRef.current;
      if (!r?.draft || !isEditable(computeMode(r, d.user, d.ui))) return;
      if (same(doc, r.draft.doc)) return;
      history.record(r.draft.doc);
      changeDraft({ doc });
    },
    [recordRef, changeDraft, history.record, d.user, d.ui],
  );

  /** Undo/redo: load the snapshot into the engine and save it. */
  const step = useCallback(
    (pick: (current: DiagramDoc) => DiagramDoc | null) => {
      const r = recordRef.current;
      if (!r?.draft || !engine) return;
      const doc = pick(r.draft.doc);
      if (!doc) return;
      engine.load(doc);
      changeDraft({ doc });
      d.clearSelection();
    },
    [recordRef, engine, changeDraft, d.clearSelection],
  );
  const undo = useCallback(() => step(history.undo), [step, history.undo]);
  const redo = useCallback(() => step(history.redo), [step, history.redo]);

  /** Change one attribute of a linked asset. Setting it back to the inventory value removes the edit. */
  const setAssetAttr = (assetId: string, key: string, value: string) => {
    const r = recordRef.current;
    if (!r?.draft) return;
    const base = d.assetById.get(assetId)?.attrs[key] ?? '';
    const forAsset = { ...(r.draft.assetEdits[assetId] ?? {}) };
    if (value === base) delete forAsset[key];
    else forAsset[key] = value;
    const edits = { ...r.draft.assetEdits, [assetId]: forAsset };
    if (!Object.keys(forAsset).length) delete edits[assetId];
    changeDraft({ assetEdits: edits });
  };

  return { autosave, history, onDocChange, undo, redo, setAssetAttr };
}
