'use client';

import { useEffect, useRef } from 'react';

import type { DiagramEngine } from '@adp/diagram-engine';
import type { Asset, DiagramDoc, DiffResult } from '@adp/diagram-model';

interface CanvasSync {
  engine: DiagramEngine | null;
  /** Reasons to reload the canvas, joined into a key. Not the document itself: see below. */
  loadKey: string;
  shownDoc: DiagramDoc | null;
  editable: boolean;
  showMarks: boolean;
  diff: DiffResult | null;
  privacy: boolean;
  assets: Asset[];
  /** Link targets: re-render link shapes when they arrive. */
  links: unknown;
  /** Called after each reload (the old selection is gone). */
  onReload: () => void;
}

/**
 * Pushes editor state into the diagram engine.
 *
 * While the user edits, the engine is the source of truth. Reloading it on every
 * change would reset selection and tools, so it reloads only when `loadKey` changes:
 * mode, version view, live version, change status, lock owner, or an explicit reload.
 */
export function useCanvasSync(s: CanvasSync) {
  const firstLoad = useRef(true);

  useEffect(() => {
    const { engine, shownDoc, diff, showMarks } = s;
    if (!engine || !shownDoc) return;
    const ghostIds = showMarks && diff ? Object.keys(diff.marks).filter((k) => diff.marks[k] === 'removed') : [];
    engine.load(shownDoc, { ghostIds });
    engine.setReadOnly(!s.editable);
    engine.setMarks(showMarks && diff ? diff.marks : {});
    if (firstLoad.current) {
      engine.zoomToFit();
      firstLoad.current = false;
    }
    s.onReload();
    // loadKey (not shownDoc) is the dependency on purpose: it lists the reasons to reload
  }, [s.engine, s.loadKey]);

  useEffect(() => s.engine?.setPrivacy(s.privacy), [s.engine, s.privacy]);
  useEffect(() => s.engine?.refreshAssets(), [s.engine, s.assets, s.links]);
}
