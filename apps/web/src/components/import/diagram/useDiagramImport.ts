'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

import {
  ImportError,
  buildDoc,
  defaultDecisions,
  matchAssets,
  needsReview,
  type AssetMatch,
  type ImportedDiagram,
  type ShapeDecision,
} from '@adp/diagram-import';
import { can, type Asset, type ChangeKind } from '@adp/diagram-model';

import { useLocations } from '@/components/locations/useLocations';
import { errorMessage, repo } from '@/lib/repo';
import { useCurrentUser } from '@/lib/session';

import { readDiagramFile } from './readDiagramFile';

export interface DiagramDetails {
  name: string;
  folder: string;
  location: string;
}

/**
 * State of the diagram import: read file → per-shape decisions (type, asset, import/skip) → built document.
 * `marks` highlights shapes still waiting for review in the preview.
 */
export function useDiagramImport() {
  const router = useRouter();
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loaded, setLoaded] = useState<{ fileName: string; diagram: ImportedDiagram } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const [decisions, setDecisions] = useState<Record<string, ShapeDecision>>({});
  const [resolved, setResolved] = useState<Set<string>>(new Set());
  const [details, setDetails] = useState<DiagramDetails>({ name: '', folder: 'Imported', location: '' });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    repo
      .assets()
      .then(setAssets)
      .catch((e) => setSaveError(errorMessage(e)));
  }, []);

  const page = loaded?.diagram.pages[pageIndex] ?? null;
  const matches = useMemo(
    () => (page ? matchAssets(page.shapes, assets) : new Map<string, AssetMatch>()),
    [page, assets],
  );

  // new page → fresh decisions
  useEffect(() => {
    if (!page) return;
    setDecisions(defaultDecisions(page, matches, assets));
    setResolved(new Set());
  }, [page, matches, assets]);

  const reviewIds = useMemo(
    () => new Set(page?.shapes.filter((s) => needsReview(s, matches.has(s.sourceId))).map((s) => s.sourceId) ?? []),
    [page, matches],
  );

  const built = useMemo(
    () => (page && Object.keys(decisions).length ? buildDoc(page, decisions) : null),
    [page, decisions],
  );

  const marks = useMemo(() => {
    const m: Record<string, ChangeKind> = {};
    if (!built) return m;
    for (const id of reviewIds) if (!resolved.has(id) && built.idMap[id]) m[built.idMap[id]] = 'modified';
    return m;
  }, [built, reviewIds, resolved]);

  // locations where this user may create diagrams (tree order); the API checks it again
  const user = useCurrentUser();
  const { tree } = useLocations();
  const locations = useMemo(() => tree.filter((l) => can(user, 'edit', l.path)).map((l) => l.name), [tree, user]);
  const usedAssets = useMemo(
    () =>
      new Set(
        Object.values(decisions)
          .filter((d) => d.action === 'import' && d.assetId)
          .map((d) => d.assetId),
      ),
    [decisions],
  );
  const openCount = [...reviewIds].filter((id) => !resolved.has(id)).length;

  async function readFile(file: File) {
    setBusy(true);
    setError(null);
    try {
      const diagram = await readDiagramFile(file);
      if (!diagram.pages.some((p) => p.shapes.length)) throw new ImportError('No shapes were found in this file.');
      setLoaded({ fileName: file.name, diagram });
      setPageIndex(
        Math.max(
          0,
          diagram.pages.findIndex((p) => p.shapes.length),
        ),
      );
      setDetails((d) => ({
        ...d,
        name: file.name.replace(/\.(drawio|xml|dio|vsdx)$/i, ''),
        location: locations[0] ?? '',
      }));
    } catch (e) {
      setError(e instanceof ImportError ? e.message : 'Could not read this file. Is it a diagrams.net or Visio file?');
    } finally {
      setBusy(false);
    }
  }

  /** Change a shape's decision. Any touch (even "Looks right" with no change) counts as reviewed. */
  function decide(id: string, patch: Partial<ShapeDecision>) {
    setDecisions((d) => ({ ...d, [id]: { ...d[id], ...patch } }));
    setResolved((r) => new Set(r).add(id));
  }

  async function save() {
    if (!built) return;
    setSaving(true);
    setSaveError(null);
    try {
      const record = await repo.create({
        name: details.name.trim() || 'Imported diagram',
        doc: built.doc,
        folder: details.folder.trim() || undefined,
        location: details.location || undefined,
      });
      router.push(`/diagrams/${record.id}`);
    } catch (e) {
      setSaveError(errorMessage(e));
      setSaving(false);
    }
  }

  return {
    assets,
    loaded,
    page,
    pageIndex,
    setPageIndex,
    busy,
    error,
    matches,
    decisions,
    resolved,
    reviewIds,
    openCount,
    usedAssets,
    built,
    marks,
    locations,
    details,
    setDetails,
    saving,
    saveError,
    readFile,
    decide,
    save,
    chooseAnotherFile: () => setLoaded(null),
  };
}
