'use client';

import { useEffect, useState } from 'react';

import type { DiagramDoc } from '@adp/diagram-model';

import { errorMessage, repo } from '@/lib/repo';

/**
 * Document of an old version, loaded on demand (the record lists versions without documents).
 * Versions never change, so loaded documents are cached for this diagram.
 */
export function useVersionDoc(id: string, version: number | null, onError: (message: string) => void) {
  const [docs, setDocs] = useState<{ id: string; byVersion: Record<number, DiagramDoc> }>({ id, byVersion: {} });
  const cache = docs.id === id ? docs.byVersion : {};

  useEffect(() => {
    if (version === null || cache[version]) return;
    repo
      .versionDoc(id, version)
      .then((doc) => setDocs((d) => ({ id, byVersion: { ...(d.id === id ? d.byVersion : {}), [version]: doc } })))
      .catch((e) => onError(errorMessage(e)));
    // cache is derived from docs; listing it would refetch on every load
  }, [id, version, docs]);

  return version === null ? undefined : cache[version];
}
