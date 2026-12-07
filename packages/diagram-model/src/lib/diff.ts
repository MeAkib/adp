import type { Asset, AssetEdits } from './assets';
import type { Connector, DiagramDoc, Shape } from './schema';

/**
 * ONE diff function feeds everything that shows "what changed":
 * the canvas marks, the Changes list, compare view and (later) the AI summary input.
 * If they all read from here, they can never disagree.
 */

export type ChangeKind = 'added' | 'removed' | 'modified';
export type ChangeTarget = 'shape' | 'connector' | 'asset';

export interface FieldChange {
  field: string;
  from: string;
  to: string;
}

export interface Change {
  kind: ChangeKind;
  target: ChangeTarget;
  /** Shape/connector id, or asset id for asset edits. */
  id: string;
  /** Human-readable name for lists. */
  title: string;
  fields: FieldChange[];
}

export interface DiffResult {
  changes: Change[];
  /** Mark per canvas cell id. Asset edits mark every shape linked to that asset. */
  marks: Record<string, ChangeKind>;
  counts: Record<ChangeKind, number>;
}

/** Position changes under this many px are noise (snap, fit). */
const MOVE_TOLERANCE = 1;

type Titler = (s: Shape) => string;

const defaultTitle: Titler = (s) => s.label || s.assetId || s.type;

function shapeFields(a: Shape, b: Shape): FieldChange[] {
  const out: FieldChange[] = [];
  if (a.type !== b.type) out.push({ field: 'type', from: a.type, to: b.type });
  if (a.label !== b.label) out.push({ field: 'label', from: a.label, to: b.label });
  if (a.assetId !== b.assetId) out.push({ field: 'asset', from: a.assetId ?? '—', to: b.assetId ?? '—' });
  if ((a.linkId ?? null) !== (b.linkId ?? null)) out.push({ field: 'link', from: a.linkId ?? '—', to: b.linkId ?? '—' });
  if (a.parentId !== b.parentId) out.push({ field: 'container', from: a.parentId ?? '—', to: b.parentId ?? '—' });
  if (Math.abs(a.w - b.w) > MOVE_TOLERANCE || Math.abs(a.h - b.h) > MOVE_TOLERANCE) {
    out.push({ field: 'size', from: `${a.w}×${a.h}`, to: `${b.w}×${b.h}` });
  }
  return out;
}

function connectorFields(a: Connector, b: Connector): FieldChange[] {
  const out: FieldChange[] = [];
  if (a.sourceId !== b.sourceId) out.push({ field: 'from', from: a.sourceId, to: b.sourceId });
  if (a.targetId !== b.targetId) out.push({ field: 'to', from: a.targetId, to: b.targetId });
  if (a.label !== b.label) out.push({ field: 'label', from: a.label, to: b.label });
  if (a.style !== b.style) out.push({ field: 'style', from: a.style, to: b.style });
  return out;
}

const moved = (a: Shape, b: Shape) => Math.abs(a.x - b.x) > MOVE_TOLERANCE || Math.abs(a.y - b.y) > MOVE_TOLERANCE;

export interface DiffOptions {
  /** Count pure moves as a modification. Default false: layout moves are not a business change. */
  includeMoves?: boolean;
  /** Label for a shape (e.g. asset name). */
  title?: Titler;
  /** Live assets + draft edits, to include asset attribute changes. */
  assets?: Asset[];
  assetEdits?: AssetEdits;
}

export function diff(live: DiagramDoc, draft: DiagramDoc, opt: DiffOptions = {}): DiffResult {
  const title = opt.title ?? defaultTitle;
  const changes: Change[] = [];
  const marks: Record<string, ChangeKind> = {};

  const liveShapes = new Map(live.shapes.map((s) => [s.id, s]));
  const draftShapes = new Map(draft.shapes.map((s) => [s.id, s]));
  const anyShape = (id: string) => draftShapes.get(id) ?? liveShapes.get(id);
  const nameOf = (id: string) => {
    const s = anyShape(id);
    return s ? title(s) : id;
  };

  for (const s of draft.shapes) {
    const old = liveShapes.get(s.id);
    if (!old) {
      changes.push({ kind: 'added', target: 'shape', id: s.id, title: title(s), fields: [] });
      marks[s.id] = 'added';
      continue;
    }
    const fields = shapeFields(old, s);
    if (opt.includeMoves && moved(old, s)) {
      fields.push({ field: 'position', from: `${old.x},${old.y}`, to: `${s.x},${s.y}` });
    }
    if (fields.length) {
      changes.push({ kind: 'modified', target: 'shape', id: s.id, title: title(s), fields });
      marks[s.id] = 'modified';
    }
  }
  for (const s of live.shapes) {
    if (!draftShapes.has(s.id)) {
      changes.push({ kind: 'removed', target: 'shape', id: s.id, title: title(s), fields: [] });
      marks[s.id] = 'removed';
    }
  }

  const liveConns = new Map(live.connectors.map((c) => [c.id, c]));
  const draftConns = new Map(draft.connectors.map((c) => [c.id, c]));
  const connTitle = (c: Connector) => `${nameOf(c.sourceId)} → ${nameOf(c.targetId)}`;

  for (const c of draft.connectors) {
    const old = liveConns.get(c.id);
    if (!old) {
      changes.push({ kind: 'added', target: 'connector', id: c.id, title: connTitle(c), fields: [] });
      marks[c.id] = 'added';
      continue;
    }
    const fields = connectorFields(old, c);
    if (fields.length) {
      changes.push({ kind: 'modified', target: 'connector', id: c.id, title: connTitle(c), fields });
      marks[c.id] = 'modified';
    }
  }
  for (const c of live.connectors) {
    if (!draftConns.has(c.id)) {
      changes.push({ kind: 'removed', target: 'connector', id: c.id, title: connTitle(c), fields: [] });
      marks[c.id] = 'removed';
    }
  }

  if (opt.assets && opt.assetEdits) {
    for (const ac of diffAssets(opt.assets, opt.assetEdits)) {
      changes.push(ac);
      for (const s of draft.shapes) {
        if (s.assetId === ac.id && !marks[s.id]) marks[s.id] = 'modified';
      }
    }
  }

  const counts = { added: 0, removed: 0, modified: 0 };
  for (const c of changes) counts[c.kind]++;
  return { changes, marks, counts };
}

/** Attribute edits made in the draft compared with the live inventory. */
export function diffAssets(assets: Asset[], edits: AssetEdits): Change[] {
  const out: Change[] = [];
  for (const [assetId, attrs] of Object.entries(edits)) {
    const asset = assets.find((a) => a.id === assetId);
    if (!asset) continue;
    const fields: FieldChange[] = [];
    for (const [k, v] of Object.entries(attrs)) {
      const from = asset.attrs[k] ?? '';
      if (from !== v) fields.push({ field: k, from: from || '—', to: v || '—' });
    }
    if (fields.length) {
      out.push({ kind: 'modified', target: 'asset', id: assetId, title: `${asset.name} (${assetId})`, fields });
    }
  }
  return out;
}

/**
 * Document for review/compare views: the draft plus "ghost" copies of
 * removed live items, so reviewers can see what disappears.
 */
export function mergeForReview(live: DiagramDoc, draft: DiagramDoc): DiagramDoc {
  const draftShapeIds = new Set(draft.shapes.map((s) => s.id));
  const draftConnIds = new Set(draft.connectors.map((c) => c.id));
  return {
    ...draft,
    shapes: [...draft.shapes, ...live.shapes.filter((s) => !draftShapeIds.has(s.id))],
    connectors: [...draft.connectors, ...live.connectors.filter((c) => !draftConnIds.has(c.id))],
  };
}

/** One-line summary, e.g. "1 added · 2 changed · 1 removed". */
export function summarize(d: DiffResult): string {
  const parts: string[] = [];
  if (d.counts.added) parts.push(`${d.counts.added} added`);
  if (d.counts.modified) parts.push(`${d.counts.modified} changed`);
  if (d.counts.removed) parts.push(`${d.counts.removed} removed`);
  return parts.length ? parts.join(' · ') : 'No changes';
}
