'use client';

import { useCallback, useMemo } from 'react';

import {
  diff as diffDocs,
  emptyDoc,
  mergeForReview,
  shapeInfo,
  validateDoc,
  type Asset,
  type AssetEdits,
  type DiagramDoc,
} from '@adp/diagram-model';

import { computeMode, isEditable, sourceFor, type UiState } from '@/lib/mode';
import { liveDoc, type DiagramRecord } from '@/lib/repo';
import type { User } from '@/lib/users';

/**
 * Everything the editor shows that is computed, not stored: the mode, the diff
 * (marks, Changes list, submit dialog) and which document the canvas shows.
 * Pure derived state — like a set of Angular `computed()` signals.
 */
export function useEditorView(
  record: DiagramRecord | null | undefined,
  user: User,
  ui: UiState,
  assets: Asset[],
  versionDoc: DiagramDoc | undefined,
) {
  const mode = record ? computeMode(record, user, ui) : 'view';
  const editable = isEditable(mode);
  const live = useMemo(() => (record ? liveDoc(record) : null), [record]);
  const draft = record?.draft ?? null;
  const assetEdits: AssetEdits = draft?.assetEdits ?? {};

  const assetById = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);
  const titleOf = useCallback(
    (s: DiagramDoc['shapes'][number]) =>
      (s.assetId && assetById.get(s.assetId)?.name) || s.label || shapeInfo(s.type).label,
    [assetById],
  );

  const diff = useMemo(
    () => (live && draft ? diffDocs(live, draft.doc, { title: titleOf, assets, assetEdits: draft.assetEdits }) : null),
    [live, draft, titleOf, assets],
  );

  const shownDoc: DiagramDoc | null = useMemo(() => {
    if (!record || !live) return null;
    switch (sourceFor(mode)) {
      case 'draft':
        return draft?.doc ?? live;
      case 'review':
        return draft ? mergeForReview(live, draft.doc) : live;
      case 'version':
        // empty until the old version has loaded (never show live under a "v2" banner)
        return versionDoc ?? emptyDoc();
      default:
        return live;
    }
  }, [record, live, draft, mode, versionDoc]);

  const showMarks = sourceFor(mode) === 'review';
  const errors = useMemo(() => (draft ? validateDoc(draft.doc).filter((i) => i.level === 'error') : []), [draft]);

  return { mode, editable, draft, assetEdits, assetById, diff, shownDoc, showMarks, errors };
}
