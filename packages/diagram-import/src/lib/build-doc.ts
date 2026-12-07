import {
  ASSET_SIZE,
  SCHEMA_VERSION,
  isContainerType,
  newId,
  type Asset,
  type Connector,
  type DiagramDoc,
  type Shape,
  type ShapeType,
} from '@adp/diagram-model';
import type { ImportedPage, ImportedShape } from './types';

export type MatchReason = 'shape-data' | 'id-in-label' | 'name';

export interface AssetMatch {
  assetId: string;
  by: MatchReason;
}

const word = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * Suggest an inventory asset for each shape:
 * 1. asset id in shape data, 2. asset id written in the label, 3. exact name.
 * One asset is used at most once per diagram (shapes store assetId; duplicates would be ambiguous).
 */
export function matchAssets(shapes: ImportedShape[], assets: Asset[]): Map<string, AssetMatch> {
  const out = new Map<string, AssetMatch>();
  const used = new Set<string>();
  const byId = new Map(assets.map((a) => [a.id.toLowerCase(), a]));
  const byName = new Map<string, Asset[]>();
  for (const a of assets) byName.set(word(a.name), [...(byName.get(word(a.name)) ?? []), a]);

  const take = (s: ImportedShape, a: Asset | undefined, by: MatchReason) => {
    if (!a || used.has(a.id) || out.has(s.sourceId)) return;
    used.add(a.id);
    out.set(s.sourceId, { assetId: a.id, by });
  };

  const candidates = shapes.filter((s) => s.kind !== 'text');
  for (const s of candidates) if (s.assetHint) take(s, byId.get(s.assetHint.toLowerCase()), 'shape-data');
  for (const s of candidates) {
    // ids like VM-APP-01 written anywhere in the label
    for (const token of s.label.split(/[\s,;()[\]]+/)) take(s, byId.get(token.toLowerCase()), 'id-in-label');
  }
  for (const s of candidates) {
    const same = byName.get(word(s.label));
    if (same?.length === 1) take(s, same[0], 'name');
  }
  return out;
}

export type ShapeAction = 'import' | 'skip';

export interface ShapeDecision {
  action: ShapeAction;
  type: ShapeType;
  assetId: string | null;
}

/** Defaults for the review list: text blocks are skipped, everything else imported. */
export function defaultDecisions(
  page: ImportedPage,
  matches: Map<string, AssetMatch>,
  assets: Asset[],
): Record<string, ShapeDecision> {
  const byId = new Map(assets.map((a) => [a.id, a]));
  const out: Record<string, ShapeDecision> = {};
  for (const s of page.shapes) {
    const m = matches.get(s.sourceId);
    const asset = m ? byId.get(m.assetId) : undefined;
    out[s.sourceId] = {
      action: s.kind === 'text' ? 'skip' : 'import',
      // a linked asset knows its own type better than the drawing does
      type: asset && !isContainerType(s.type) ? asset.type : s.type,
      assetId: asset?.id ?? null,
    };
  }
  return out;
}

/**
 * Items a person should look at: text and pictures (keep or skip?), and shapes
 * whose type we only guessed and that matched no asset.
 */
export function needsReview(s: ImportedShape, matched: boolean): boolean {
  if (s.kind === 'text' || s.kind === 'image') return true;
  if (s.kind === 'container') return false;
  return !matched && s.typeSource !== 'stencil';
}

export interface BuildResult {
  doc: DiagramDoc;
  /** Source id → new shape id (to highlight review items in a preview). */
  idMap: Record<string, string>;
  shapeCount: number;
  connectorCount: number;
  skippedConnectors: number;
}

const GRID = 8;
const MARGIN = 40;
const GROUP_PAD = { top: 48, left: 24, right: 24, bottom: 24 };
const snap = (v: number) => Math.round(v / GRID) * GRID;

/**
 * Redraw an imported page in our style:
 * - asset shapes become fixed-size cards at the source shape's centre,
 * - the layout is scaled up when source icons are smaller than our cards (no overlaps),
 * - groups grow to fit their children,
 * - shapes and connections get new app ids (UUID v7).
 */
export function buildDoc(page: ImportedPage, decisions: Record<string, ShapeDecision>): BuildResult {
  const kept = page.shapes.filter((s) => decisions[s.sourceId]?.action === 'import');
  const keptIds = new Set(kept.map((s) => s.sourceId));
  const srcById = new Map(page.shapes.map((s) => [s.sourceId, s]));
  const typeOf = (s: ImportedShape) => decisions[s.sourceId]?.type ?? s.type;

  // Parent = nearest kept container ancestor that may hold this type.
  // Files often draw group boxes *around* shapes without nesting them (AWS/Azure VPCs,
  // Visio containers), so when the file gives no usable parent we use geometry:
  // the smallest kept container whose box fully contains the shape.
  const containers = kept.filter((s) => isContainerType(typeOf(s)));
  const area = (s: ImportedShape) => s.w * s.h;
  const inside = (a: ImportedShape, b: ImportedShape) =>
    a.x >= b.x - 2 && a.y >= b.y - 2 && a.x + a.w <= b.x + b.w + 2 && a.y + a.h <= b.y + b.h + 2;
  const parentCache = new Map<string, string | null>();
  const parentOf = (s: ImportedShape): string | null => {
    if (parentCache.has(s.sourceId)) return parentCache.get(s.sourceId) ?? null;
    let found: string | null = null;
    for (let p = s.parentSourceId; p; p = srcById.get(p)?.parentSourceId ?? null) {
      const ps = srcById.get(p);
      if (ps && keptIds.has(p) && isContainerType(typeOf(ps)) && canHold(typeOf(ps), typeOf(s))) {
        found = p;
        break;
      }
    }
    if (!found) {
      const box = containers
        .filter((c) => c !== s && area(c) > area(s) && inside(s, c) && canHold(typeOf(c), typeOf(s)))
        .sort((a, b) => area(a) - area(b))[0];
      found = box?.sourceId ?? null;
    }
    parentCache.set(s.sourceId, found);
    return found;
  };

  const nodes = kept.filter((s) => !isContainerType(typeOf(s)));
  const k = layoutScale(nodes);

  const idMap = new Map(kept.map((s) => [s.sourceId, newId()]));
  const rects = new Map<string, { x: number; y: number; w: number; h: number }>();
  for (const s of kept) {
    const cx = (s.x + s.w / 2) * k;
    const cy = (s.y + s.h / 2) * k;
    if (isContainerType(typeOf(s)))
      rects.set(s.sourceId, { x: s.x * k, y: s.y * k, w: Math.max(s.w * k, 200), h: Math.max(s.h * k, 120) });
    else
      rects.set(s.sourceId, { x: cx - ASSET_SIZE.w / 2, y: cy - ASSET_SIZE.h / 2, w: ASSET_SIZE.w, h: ASSET_SIZE.h });
  }

  // grow groups around children, deepest first
  const depth = (s: ImportedShape) => {
    let d = 0;
    // max 20 levels: protects against a cycle in a broken file
    for (let p = parentOf(s); p && d < 20; p = parentOf(srcById.get(p) as ImportedShape)) d++;
    return d;
  };
  const groups = kept.filter((s) => isContainerType(typeOf(s))).sort((a, b) => depth(b) - depth(a));
  for (const g of groups) {
    const r = rects.get(g.sourceId);
    if (!r) continue;
    const kids = kept
      .filter((s) => parentOf(s) === g.sourceId)
      .map((s) => rects.get(s.sourceId))
      .filter((x): x is NonNullable<typeof x> => !!x);
    if (!kids.length) continue;
    const minX = Math.min(r.x, ...kids.map((c) => c.x - GROUP_PAD.left));
    const minY = Math.min(r.y, ...kids.map((c) => c.y - GROUP_PAD.top));
    const maxX = Math.max(r.x + r.w, ...kids.map((c) => c.x + c.w + GROUP_PAD.right));
    const maxY = Math.max(r.y + r.h, ...kids.map((c) => c.y + c.h + GROUP_PAD.bottom));
    rects.set(g.sourceId, { x: minX, y: minY, w: maxX - minX, h: maxY - minY });
  }

  // move everything so the top-left item sits at the margin, on the grid
  const all = [...rects.values()];
  const dx = MARGIN - Math.min(...all.map((r) => r.x), MARGIN);
  const dy = MARGIN - Math.min(...all.map((r) => r.y), MARGIN);

  const shapes: Shape[] = kept.map((s) => {
    const r = rects.get(s.sourceId) as { x: number; y: number; w: number; h: number };
    const d = decisions[s.sourceId];
    const parent = parentOf(s);
    return {
      id: idMap.get(s.sourceId) as string,
      type: typeOf(s),
      x: snap(r.x + dx),
      y: snap(r.y + dy),
      // cards keep their fixed size; only groups snap to the grid
      w: isContainerType(typeOf(s)) ? snap(r.w) : r.w,
      h: isContainerType(typeOf(s)) ? snap(r.h) : r.h,
      label: d?.assetId ? '' : s.label.slice(0, 120),
      assetId: d?.assetId ?? null,
      parentId: parent ? (idMap.get(parent) ?? null) : null,
    };
  });

  let skippedConnectors = 0;
  const connectors: Connector[] = [];
  for (const c of page.connectors) {
    const from = idMap.get(c.from);
    const to = idMap.get(c.to);
    if (!from || !to || from === to) {
      skippedConnectors++;
      continue;
    }
    connectors.push({
      id: newId(),
      sourceId: from,
      targetId: to,
      label: c.label.slice(0, 80),
      style: c.dashed ? 'dashed' : 'solid',
      vertices: [],
    });
  }

  return {
    doc: { schemaVersion: SCHEMA_VERSION, shapes, connectors },
    idMap: Object.fromEntries(idMap),
    shapeCount: shapes.length,
    connectorCount: connectors.length,
    skippedConnectors,
  };
}

/**
 * Smallest scale (1–4) at which no two cards overlap. Our cards (168×60) are
 * usually bigger than the source icons, so the layout must spread out — but
 * only as much as needed. For each pair of shapes, the centres must end up
 * at least a card width apart horizontally OR a card height apart vertically.
 */
function layoutScale(nodes: ImportedShape[]): number {
  const GAP = 24;
  const needW = ASSET_SIZE.w + GAP;
  const needH = ASSET_SIZE.h + GAP;
  const c = nodes.map((s) => ({ x: s.x + s.w / 2, y: s.y + s.h / 2 }));
  let k = 1;
  for (let i = 0; i < c.length; i++) {
    for (let j = i + 1; j < c.length; j++) {
      const dx = Math.abs(c[i].x - c[j].x);
      const dy = Math.abs(c[i].y - c[j].y);
      const kx = dx > 0 ? needW / dx : Infinity;
      const ky = dy > 0 ? needH / dy : Infinity;
      const pair = Math.min(kx, ky);
      if (pair > k && pair !== Infinity) k = pair;
    }
  }
  // shapes stacked exactly on top of each other cannot be separated by scaling
  return Math.min(4, k);
}

/** Same rule as the editor: a host holds nodes; a zone holds anything (zones can nest). */
function canHold(parent: ShapeType, child: ShapeType): boolean {
  if (parent === 'host') return !isContainerType(child);
  return parent === 'zone';
}
