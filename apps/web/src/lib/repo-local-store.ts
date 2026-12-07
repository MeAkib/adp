import {
  DEFAULT_LOCK_IDLE_MINUTES,
  DEMO_DIAGRAMS,
  DEMO_LOCATIONS,
  SAMPLE_ASSETS,
  changeLabel,
  demoLocationByName,
  demoTime,
  emptyDoc,
  newId,
  type Asset,
  type AssetEdits,
  type ChangeInfo,
  type DiagramDoc,
  type DiagramRecord,
  type LockInfo,
  type LocationNode,
} from '@adp/diagram-model';

/*
 * Browser-only demo storage (localStorage): the shapes of a diagram, its versions, draft,
 * lock and change requests — the same data the API keeps in PostgreSQL.
 */

export interface LocalChange {
  id: string;
  number: number;
  status: 'pending' | 'returned' | 'approved' | 'withdrawn';
  baseVersion: number;
  doc: DiagramDoc;
  assetEdits: AssetEdits;
  note: string;
  submittedBy: string;
  submittedAt: string;
  reviewedBy?: string;
  reviewComment?: string;
}

export interface LocalDiagram {
  id: string;
  name: string;
  folder: string;
  /** Location name (demo names are unique). */
  location: string;
  ownerId: string;
  liveVersion: number;
  versions: {
    version: number;
    doc: DiagramDoc;
    approvedAt: string;
    approvedBy: string;
    note: string;
    assetEdits?: AssetEdits;
  }[];
  draft: { doc: DiagramDoc; assetEdits: AssetEdits; authorId: string; updatedAt: string; baseVersion: number } | null;
  lock: LockInfo | null;
  changes: LocalChange[];
  updatedAt: string;
  deleted?: boolean;
}

export interface Store {
  diagrams: LocalDiagram[];
  nextChange: number;
}

/** v3: location tree + grants, the linked WAN diagram (v2 had two flat locations). */
export const KEY = 'adp.diagrams.v3';
export const ASSETS_KEY = 'adp.assets.v2';
export const OLD_KEYS = ['adp.diagrams.v1', 'adp.assetEdits.v1', 'adp.diagrams.v2'];

export const now = () => new Date().toISOString();

export const lockFor = (userId: string, since = now()): LockInfo => ({
  userId,
  since,
  expiresAt: new Date(Date.now() + DEFAULT_LOCK_IDLE_MINUTES * 60_000).toISOString(),
});

export function locationOf(d: Pick<LocalDiagram, 'location'>): LocationNode {
  return demoLocationByName(d.location) ?? DEMO_LOCATIONS[0];
}

export function seed(): Store {
  let nextChange = 1;
  const diagrams = DEMO_DIAGRAMS.map((d): LocalDiagram => {
    const live = d.versions.at(-1)?.version ?? 0;
    return {
      id: d.id,
      name: d.name,
      folder: d.folder,
      location: d.location,
      ownerId: d.ownerId,
      liveVersion: live,
      versions: d.versions.map((v) => ({
        version: v.version,
        doc: v.doc,
        approvedAt: demoTime(v.daysAgo),
        approvedBy: v.approvedBy,
        note: v.note,
      })),
      draft: d.draft
        ? {
            doc: d.draft.doc,
            assetEdits: d.draft.assetEdits,
            authorId: d.draft.authorId,
            updatedAt: demoTime(d.draft.daysAgo, 15),
            baseVersion: live,
          }
        : null,
      lock: d.lock ? lockFor(d.lock.userId, demoTime(d.lock.daysAgo, 9)) : null,
      changes:
        d.pending && d.draft
          ? [
              {
                id: newId(),
                number: nextChange++,
                status: 'pending',
                baseVersion: live,
                doc: d.draft.doc,
                assetEdits: d.draft.assetEdits,
                note: d.pending.note,
                submittedBy: d.pending.submittedBy,
                submittedAt: demoTime(d.pending.daysAgo, 16),
              },
            ]
          : [],
      updatedAt: demoTime(d.draft?.daysAgo ?? d.versions.at(-1)?.daysAgo ?? 0, 15),
    };
  });
  return { diagrams, nextChange };
}

function read<T>(key: string, fallback: () => T): T {
  if (typeof window === 'undefined') return fallback();
  try {
    const raw = window.localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T;
  } catch {
    /* storage blocked or corrupt: fall back to seed */
  }
  const value = fallback();
  write(key, value);
  return value;
}

export function write(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* quota or private mode: keep working in memory */
  }
}

export const loadStore = () => read(KEY, seed);
export const loadAssets = () => read<Asset[]>(ASSETS_KEY, () => SAMPLE_ASSETS);

function activeChange(d: LocalDiagram): ChangeInfo | null {
  const cr = d.changes.at(-1);
  if (!cr || !(cr.status === 'pending' || (cr.status === 'returned' && d.draft))) return null;
  return {
    id: cr.id,
    label: changeLabel(cr.number),
    status: cr.status,
    // the browser demo is one-step
    stage: 'review',
    steps: 1,
    submittedBy: cr.submittedBy,
    submittedAt: cr.submittedAt,
    note: cr.note,
    ...(cr.reviewComment !== undefined && { reviewComment: cr.reviewComment }),
    ...(cr.reviewedBy !== undefined && { reviewedBy: cr.reviewedBy }),
  };
}

export function toRecord(d: LocalDiagram): DiagramRecord {
  const loc = locationOf(d);
  return structuredClone({
    id: d.id,
    name: d.name,
    folder: d.folder,
    location: loc.name,
    locationId: loc.id,
    locationPath: loc.path,
    ownerId: d.ownerId,
    liveVersion: d.liveVersion,
    lock: d.lock,
    change: activeChange(d),
    updatedAt: d.updatedAt,
    liveDoc: d.versions.find((v) => v.version === d.liveVersion)?.doc ?? emptyDoc(),
    versions: d.versions.map(({ doc: _doc, assetEdits: _e, ...meta }) => meta),
    draft: d.draft && {
      doc: d.draft.doc,
      assetEdits: d.draft.assetEdits,
      authorId: d.draft.authorId,
      updatedAt: d.draft.updatedAt,
    },
  });
}

export const pendingOf = (d: LocalDiagram) => (d.changes.at(-1)?.status === 'pending' ? d.changes.at(-1) : undefined);
export const liveOf = (d: LocalDiagram) => d.versions.find((v) => v.version === d.liveVersion)?.doc ?? emptyDoc();
