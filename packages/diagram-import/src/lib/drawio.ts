import { inflateSync, strFromU8 } from 'fflate';
import { assetHintFrom, containerType, detectType } from './detect';
import {
  ImportError,
  type ImportedConnector,
  type ImportedDiagram,
  type ImportedPage,
  type ImportedShape,
} from './types';
import { asArray, createParser, htmlToText, textOf } from './xml';

/**
 * diagrams.net / draw.io (.drawio, .xml).
 *
 * File shapes we accept:
 *   <mxfile><diagram name="Page-1"><mxGraphModel>…</mxGraphModel></diagram></mxfile>   (plain, current default)
 *   <mxfile><diagram name="Page-1">base64(deflateRaw(encodeURIComponent(xml)))</diagram></mxfile>   (compressed)
 *   <mxGraphModel>…</mxGraphModel>   (plain export)
 *
 * Inside: mxCell id="0" is the root, its children are layers, everything else is content.
 * Child geometry is relative to the parent vertex.
 */

interface RawCell {
  id: string;
  parent?: string;
  value: string;
  style: string;
  vertex: boolean;
  edge: boolean;
  source?: string;
  target?: string;
  geo?: { x: number; y: number; w: number; h: number };
  props: Record<string, string>;
}

const parser = createParser(['diagram', 'mxCell', 'UserObject', 'object', 'mxGraphModel']);

function styleMap(style: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of style.split(';')) {
    if (!part) continue;
    const i = part.indexOf('=');
    if (i < 0)
      out[part] = '1'; // bare names like "text", "ellipse", "swimlane"
    else out[part.slice(0, i)] = part.slice(i + 1);
  }
  return out;
}

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

function readCell(cell: Record<string, unknown>, wrapper?: Record<string, unknown>): RawCell {
  const geo = cell['mxGeometry'] as Record<string, unknown> | undefined;
  // a <UserObject>/<object> wrapper holds the id, label and custom properties
  const props: Record<string, string> = {};
  if (wrapper) {
    for (const [k, v] of Object.entries(wrapper)) {
      if (typeof v === 'string' && !['id', 'label', 'placeholders', 'tooltip', 'link'].includes(k)) props[k] = v;
    }
  }
  return {
    id: String((wrapper?.['id'] ?? cell['id']) || ''),
    parent: cell['parent'] as string | undefined,
    value: String((wrapper ? wrapper['label'] : cell['value']) ?? ''),
    style: String(cell['style'] ?? ''),
    vertex: cell['vertex'] === '1',
    edge: cell['edge'] === '1',
    source: cell['source'] as string | undefined,
    target: cell['target'] as string | undefined,
    geo: geo ? { x: num(geo['x']), y: num(geo['y']), w: num(geo['width']), h: num(geo['height']) } : undefined,
    props,
  };
}

function decodeCompressed(text: string): string {
  try {
    const bin = atob(text.trim());
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return decodeURIComponent(strFromU8(inflateSync(bytes)));
  } catch {
    throw new ImportError(
      'This draw.io page is compressed in a way we cannot read. In diagrams.net use File → Properties → uncheck "Compressed", then save again.',
    );
  }
}

function modelsOf(xml: string): { name: string; model: Record<string, unknown> }[] {
  let doc: Record<string, unknown>;
  try {
    doc = parser.parse(xml) as Record<string, unknown>;
  } catch {
    throw new ImportError('The file is not valid XML.');
  }
  const mxfile = doc['mxfile'] as Record<string, unknown> | undefined;
  if (mxfile) {
    return asArray(mxfile['diagram'] as (Record<string, unknown> | string)[]).map((raw, i) => {
      // a <diagram> with only text (no attributes) is parsed as a plain string
      const d = typeof raw === 'string' ? { '#text': raw } : raw;
      const name = String(d['name'] ?? `Page ${i + 1}`);
      const inline = asArray(d['mxGraphModel'] as Record<string, unknown>[])[0];
      if (inline) return { name, model: inline };
      const packed = textOf(d['#text']).trim();
      if (!packed) throw new ImportError(`Page "${name}" is empty.`);
      const inner = parser.parse(decodeCompressed(packed)) as Record<string, unknown>;
      const model = asArray(inner['mxGraphModel'] as Record<string, unknown>[])[0];
      if (!model) throw new ImportError(`Page "${name}" has no diagram data.`);
      return { name, model };
    });
  }
  const model = asArray(doc['mxGraphModel'] as Record<string, unknown>[])[0];
  if (model) return [{ name: 'Page 1', model }];
  throw new ImportError('This does not look like a diagrams.net file (no <mxfile> or <mxGraphModel>).');
}

function describe(style: Record<string, string>, label: string): string {
  if (style['shape']?.startsWith('mxgraph.')) return `Stencil ${style['shape'].replace('mxgraph.', '')}`;
  if ('image' in style || style['shape'] === 'image') return 'Picture shape';
  if ('text' in style) return 'Text block';
  if ('ellipse' in style) return label ? 'Ellipse with text' : 'Ellipse, no text';
  return label ? 'Generic shape with text' : 'Generic shape, no text';
}

function readPage(name: string, model: Record<string, unknown>): ImportedPage {
  const root = (model['root'] ?? {}) as Record<string, unknown>;
  const cells: RawCell[] = [
    ...asArray(root['mxCell'] as Record<string, unknown>[]).map((c) => readCell(c)),
    ...[
      ...asArray(root['UserObject'] as Record<string, unknown>[]),
      ...asArray(root['object'] as Record<string, unknown>[]),
    ].map((w) => readCell((asArray(w['mxCell'] as Record<string, unknown>[])[0] ?? {}) as Record<string, unknown>, w)),
  ];
  const byId = new Map(cells.map((c) => [c.id, c]));
  const warnings: string[] = [];

  // root = no parent; layers = children of root
  const rootIds = new Set(cells.filter((c) => !c.parent).map((c) => c.id));
  const layerIds = new Set(
    cells.filter((c) => c.parent && rootIds.has(c.parent) && !c.vertex && !c.edge).map((c) => c.id),
  );
  const isContent = (c: RawCell) => !rootIds.has(c.id) && !layerIds.has(c.id);

  // edge labels are child vertices of an edge
  const edgeLabels = new Map<string, string>();
  const childrenOf = new Map<string, RawCell[]>();
  for (const c of cells) {
    if (!isContent(c) || !c.parent) continue;
    const parent = byId.get(c.parent);
    if (parent?.edge && c.vertex) {
      const t = htmlToText(c.value);
      if (t) edgeLabels.set(parent.id, [edgeLabels.get(parent.id), t].filter(Boolean).join(' '));
      continue;
    }
    if (!childrenOf.has(c.parent)) childrenOf.set(c.parent, []);
    childrenOf.get(c.parent)?.push(c);
  }

  const shapes: ImportedShape[] = [];
  const shapeIds = new Set<string>();
  /** Shapes with no stencil (rectangles, rounded boxes) — candidates for zones drawn around shapes. */
  const plainIds = new Set<string>();

  const walk = (c: RawCell, ox: number, oy: number, keptParent: string | null) => {
    if (!c.vertex || !c.geo) {
      if (c.vertex) warnings.push(`Skipped "${htmlToText(c.value) || c.id}": no position.`);
      return;
    }
    const style = styleMap(c.style);
    const label = htmlToText(c.value);
    const x = ox + c.geo.x;
    const y = oy + c.geo.y;
    const kids = childrenOf.get(c.id) ?? [];
    const isGroup = 'group' in style;
    // AWS/Azure-style group boxes (grIcon, *.group*) are containers even when shapes are only drawn on top of them
    const groupStencil = !!style['grIcon'] || /\.group/i.test(style['shape'] ?? '');
    const isContainer =
      !isGroup &&
      ('swimlane' in style ||
        style['container'] === '1' ||
        groupStencil ||
        (kids.some((k) => k.vertex) && !style['shape']?.startsWith('mxgraph.')));

    // draw.io "group" cells are invisible: drop the group, keep its children
    if (isGroup) {
      for (const k of kids) walk(k, x, y, keptParent);
      return;
    }

    // AWS icons keep the real name in resIcon/prIcon/grIcon (shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.ec2)
    const stencil =
      [style['shape'], style['resIcon'], style['prIcon'], style['grIcon']].filter(Boolean).join(' ') ||
      Object.keys(style).join(' ');
    if (isContainer) {
      shapes.push({
        sourceId: c.id,
        label,
        kind: 'container',
        type: containerType(label, stencil),
        typeSource: 'stencil',
        description: `Container with ${kids.filter((k) => k.vertex).length} shapes`,
        x,
        y,
        w: c.geo.w,
        h: c.geo.h,
        parentSourceId: keptParent,
        props: c.props,
        assetHint: assetHintFrom(c.props),
      });
      shapeIds.add(c.id);
      for (const k of kids) walk(k, x, y, c.id);
      return;
    }

    const kind = 'text' in style ? 'text' : 'image' in style || style['shape'] === 'image' ? 'image' : 'shape';
    if (kind === 'shape' && (!style['shape'] || /^(rect|rectangle|rounded)$/.test(style['shape']))) plainIds.add(c.id);
    const { type, source } = detectType(kind === 'shape' ? stencil : '', label);
    shapes.push({
      sourceId: c.id,
      label,
      kind,
      type,
      typeSource: source,
      description: describe(style, label),
      x,
      y,
      w: c.geo.w,
      h: c.geo.h,
      parentSourceId: keptParent,
      props: c.props,
      assetHint: assetHintFrom(c.props),
    });
    shapeIds.add(c.id);
  };

  for (const c of cells) {
    if (isContent(c) && c.parent && layerIds.has(c.parent)) walk(c, 0, 0, null);
    else if (isContent(c) && c.parent && rootIds.has(c.parent) && c.vertex) walk(c, 0, 0, null);
  }

  // A plain box (no stencil) drawn around other shapes is a zone, even without nesting.
  // This is how most people draw zones/subnets in draw.io.
  const solid = shapes.filter((s) => s.kind === 'shape' || s.kind === 'image' || s.kind === 'container');
  for (const box of shapes) {
    if (box.kind !== 'shape' || !plainIds.has(box.sourceId)) continue;
    const inside = solid.filter(
      (o) =>
        o !== box &&
        o.w * o.h < box.w * box.h &&
        o.x >= box.x &&
        o.y >= box.y &&
        o.x + o.w <= box.x + box.w &&
        o.y + o.h <= box.y + box.h,
    );
    if (!inside.length) continue;
    box.kind = 'container';
    box.type = containerType(box.label, '');
    box.typeSource = 'stencil';
    box.description = `Box drawn around ${inside.length} shape${inside.length > 1 ? 's' : ''}`;
  }

  // an edge that points at a flattened group cannot be placed
  const connectors: ImportedConnector[] = [];
  let dangling = 0;
  for (const c of cells) {
    if (!c.edge || !isContent(c)) continue;
    if (!c.source || !c.target || !shapeIds.has(c.source) || !shapeIds.has(c.target)) {
      dangling++;
      continue;
    }
    const style = styleMap(c.style);
    connectors.push({
      sourceId: c.id,
      from: c.source,
      to: c.target,
      label: htmlToText(c.value) || edgeLabels.get(c.id) || '',
      dashed: style['dashed'] === '1',
    });
  }
  if (dangling) {
    warnings.push(
      `${dangling} line${dangling > 1 ? 's have' : ' has'} a loose end (not attached to a shape at both ends, e.g. a backbone drawn as a line) and will be skipped.`,
    );
  }
  return { name, shapes, connectors, warnings };
}

export function parseDrawio(xml: string): ImportedDiagram {
  const pages = modelsOf(xml).map(({ name, model }) => readPage(name, model));
  return { format: 'drawio', pages };
}
