'use client';

import { useCallback, useEffect, useMemo } from 'react';
import { create } from 'zustand';

import { pathLabel, treeOrder, type LocationInfo } from '@adp/diagram-model';

import { errorMessage, repo } from '@/lib/repo';
import { useSession } from '@/lib/session';

interface LocState {
  list: LocationInfo[] | null;
  error: string | null;
  set: (list: LocationInfo[] | null, error?: string | null) => void;
}

/** Location tree as the user sees it, shared by every screen (loaded once, reloaded after admin changes). */
const useLocStore = create<LocState>()((set) => ({
  list: null,
  error: null,
  set: (list, error = null) => set({ list, error }),
}));

export async function reloadLocations() {
  try {
    useLocStore.getState().set(await repo.locations());
  } catch (e) {
    useLocStore.getState().set(useLocStore.getState().list, errorMessage(e));
  }
}

/** Replace the cached tree with what an admin command returned. */
export const setLocations = (list: LocationInfo[]) => useLocStore.getState().set(list);

export function useLocations() {
  const { list, error } = useLocStore();
  // reload when the signed-in user changes (different scope)
  const userKey = useSession((s) => s.apiUser?.id ?? s.demoUserId);
  useEffect(() => {
    void reloadLocations();
  }, [userKey]);

  const tree = useMemo(() => treeOrder(list ?? []), [list]);
  const nameOf = useCallback((id: string) => list?.find((l) => l.id === id)?.name, [list]);
  /** "Australia › Sydney DC" */
  const label = useCallback((path: string) => pathLabel(path, nameOf), [nameOf]);
  return { list, tree, error, label, nameOf, reload: reloadLocations };
}
