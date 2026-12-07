'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { linkTargets, type DiagramDoc, type DiagramRef } from '@adp/diagram-model';

import { repo } from '@/lib/repo';

/**
 * Targets of the diagram-link shapes on screen, as this user may see them
 * (a locked card when outside their locations). Fetched once per id.
 */
export function useLinkRefs(docs: (DiagramDoc | null | undefined)[]) {
  const [refs, setRefs] = useState<Map<string, DiagramRef>>(() => new Map());
  const known = useRef(refs);
  known.current = refs;

  const ensure = useCallback(async (ids: string[]) => {
    const missing = ids.filter((i) => i && !known.current.has(i));
    if (!missing.length) return;
    try {
      const got = await repo.refs(missing);
      setRefs((m) => {
        const next = new Map(m);
        for (const r of got) next.set(r.id, r);
        return next;
      });
    } catch {
      // links show "Diagram link" until the next try
    }
  }, []);

  const wanted = useMemo(
    () => [...new Set(docs.flatMap((d) => (d ? linkTargets(d) : [])))].sort().join(','),
    docs,
  );
  useEffect(() => {
    if (wanted) void ensure(wanted.split(','));
  }, [wanted, ensure]);

  return { refs, ensure };
}

export type LinkRefs = ReturnType<typeof useLinkRefs>;

const Ctx = createContext<LinkRefs | null>(null);
export const LinkRefsProvider = Ctx.Provider;

/** Link targets for components deep in the inspector. */
export function useLinkTargets(): LinkRefs {
  const v = useContext(Ctx);
  if (!v) throw new Error('useLinkTargets outside LinkRefsProvider');
  return v;
}
