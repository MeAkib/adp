'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import type { Asset, DiagramRecord as Rec } from '@adp/diagram-model';

import { errorMessage, repo, type DiagramRecord } from '@/lib/repo';

/** Asset ids used by the live version and the draft (shared assets from other locations come back restricted). */
const usedAssets = (r: Rec | null) =>
  r ? [...new Set([...r.liveDoc.shapes, ...(r.draft?.doc.shapes ?? [])].flatMap((s) => (s.assetId ? [s.assetId] : [])))] : [];

/**
 * The diagram record and the asset list, loaded from the repository.
 * `record` is undefined while loading and null when not found.
 * `recordRef` always holds the latest record, for callbacks that must not re-subscribe.
 */
export function useDiagramRecord(id: string) {
  const [record, setRecord] = useState<DiagramRecord | null | undefined>(undefined);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [error, setError] = useState<string | null>(null);
  const recordRef = useRef(record);
  recordRef.current = record;

  /** Show a record (from a command, or a local edit) right away. */
  const show = useCallback((next: DiagramRecord | null) => {
    recordRef.current = next;
    setRecord(next);
  }, []);

  /** Load (or reload after a rejected command) the record and the asset list. */
  const load = useCallback(async () => {
    try {
      const r = await repo.get(id);
      const a = await repo.assets(usedAssets(r));
      show(r);
      setAssets(a);
    } catch (e) {
      setError(errorMessage(e));
      if (recordRef.current === undefined) show(null);
    }
  }, [id, show]);

  useEffect(() => void load(), [load]);

  const reloadAssets = useCallback(async () => setAssets(await repo.assets(usedAssets(recordRef.current ?? null))), []);

  return { record, recordRef, show, load, assets, reloadAssets, error, setError };
}
