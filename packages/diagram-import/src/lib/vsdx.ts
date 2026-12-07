import { strFromU8, unzipSync } from 'fflate';
import { assetHintFrom, containerType, detectType } from './detect';
import {
  ImportError,
  type ImportedConnector,
  type ImportedDiagram,
  type ImportedPage,
  type ImportedShape,
} from './types';
import { asArray, createParser, textOf } from './xml';

/**
 * Microsoft Visio (.vsdx) — a zip of XML parts (Open Packaging Conventions).
 *
 *   visio/pages/pages.xml            page list (+ PageHeight for the y flip)
 *   visio/pages/_rels/pages.xml.rels page id → page file
 *   visio/pages/pageN.xml            <Shapes> and <Connects>
 *   visio/masters/masters.xml        master (stencil) names, e.g. "Router"
 *
 * Units are inches with Y pointing up. PinX/PinY is the shape's pin (centre by default).
 * Children of a group use the group's local coordinates (origin = group's bottom-left).
 */

const PX_PER_INCH = 96;
const parser = createParser(['Page', 'Relationship', 'Master', 'Shape', 'Cell', 'Section', 'Row', 'Connect']);

type Node = Record<string, unknown>;

interface MasterInfo {
  name: string;
  cells: Map<string, string>;
  text: string;
  props: Record<string, string>;
  /** "Container" for Visio container shapes. */
  structure: string;
}

const cleanText = (t: string) => t.replace(/\s+/g, ' ').trim();

/** Value of a row in the User section, e.g. User.msvStructureType. */
function userValue(shape: Node, row: string): string {
  for (const section of asArray(shape['Section'] as Node[])) {
    if (section['N'] !== 'User') continue;
    for (const r of asArray(section['Row'] as Node[])) {
      if (r['N'] !== row) continue;
      const v = asArray(r['Cell'] as Node[]).find((c) => c['N'] === 'Value');
      return String(v?.['V'] ?? '').replace(/^"|"$/g, '');
    }
  }
  return '';
}

const cellsOf = (shape: Node): Map<string, string> => {
  const m = new Map<string, string>();
  for (const c of asArray(shape['Cell'] as Node[])) m.set(String(c['N']), String(c['V'] ?? ''));
  return m;
};

function shapeData(shape: Node): Record<string, string> {
  const out: Record<string, string> = {};
  for (const section of asArray(shape['Section'] as Node[])) {
    if (section['N'] !== 'Property') continue;
    for (const row of asArray(section['Row'] as Node[])) {
      const cells = new Map(asArray(row['Cell'] as Node[]).map((c) => [String(c['N']), String(c['V'] ?? '')]));
      const key = cells.get('Label') || String(row['N'] ?? '');
      const value = cells.get('Value') ?? '';
      if (key && value) out[key] = value;
    }
  }
  return out;
}

function readZip(bytes: Uint8Array): Record<string, Uint8Array> {
  try {
    return unzipSync(bytes);
  } catch {
    throw new ImportError(
      'This file is not a valid .vsdx (it should be a zip package). Old .vsd files are not supported — save as .vsdx in Visio first.',
    );
  }
}

const xmlOf = (files: Record<string, Uint8Array>, path: string): Node | null => {
  const f = files[path];
  return f ? (parser.parse(strFromU8(f)) as Node) : null;
};

export function parseVsdx(bytes: Uint8Array): ImportedDiagram {
  const files = readZip(bytes);
  const pagesXml = xmlOf(files, 'visio/pages/pages.xml');
  if (!pagesXml) throw new ImportError('No pages found. Is this a Visio drawing (.vsdx)?');

  const rels = new Map<string, string>();
  const relsXml = xmlOf(files, 'visio/pages/_rels/pages.xml.rels');
  for (const r of asArray((relsXml?.['Relationships'] as Node | undefined)?.['Relationship'] as Node[])) {
    rels.set(String(r['Id']), String(r['Target']));
  }

  const masters = new Map<string, MasterInfo>();
  const mastersXml = xmlOf(files, 'visio/masters/masters.xml');
  const masterRels = new Map<string, string>();
  for (const r of asArray(
    (xmlOf(files, 'visio/masters/_rels/masters.xml.rels')?.['Relationships'] as Node | undefined)?.[
      'Relationship'
    ] as Node[],
  )) {
    masterRels.set(String(r['Id']), String(r['Target']));
  }
  for (const m of asArray((mastersXml?.['Masters'] as Node | undefined)?.['Master'] as Node[])) {
    const target = masterRels.get(String((m['Rel'] as Node | undefined)?.['r:id'] ?? ''));
    const content = target ? xmlOf(files, target.startsWith('/') ? target.slice(1) : `visio/masters/${target}`) : null;
    // a master usually has one top-level shape: it holds the defaults instances inherit
    const top = asArray(
      ((content?.['MasterContents'] as Node | undefined)?.['Shapes'] as Node | undefined)?.['Shape'] as Node[],
    )[0];
    masters.set(String(m['ID']), {
      name: String(m['NameU'] ?? m['Name'] ?? ''),
      cells: top ? cellsOf(top) : new Map(),
      text: top ? cleanText(textOf(top['Text'])) : '',
      props: top ? shapeData(top) : {},
      structure: top ? userValue(top, 'msvStructureType') : '',
    });
  }

  const pages: ImportedPage[] = [];
  for (const [i, page] of asArray((pagesXml['Pages'] as Node | undefined)?.['Page'] as Node[]).entries()) {
    if (page['Background'] === '1') continue; // background pages hold title blocks, not content
    const relId = String((page['Rel'] as Node | undefined)?.['r:id'] ?? '');
    const target = rels.get(relId) ?? `page${i + 1}.xml`;
    const path = target.startsWith('/') ? target.slice(1) : `visio/pages/${target}`;
    const pageHeight = Number(cellsOf((page['PageSheet'] ?? {}) as Node).get('PageHeight') ?? 11) || 11;
    const content = xmlOf(files, path);
    const name = String(page['NameU'] ?? page['Name'] ?? `Page ${i + 1}`);
    if (!content) {
      pages.push({ name, shapes: [], connectors: [], warnings: [`Page file ${path} is missing.`] });
      continue;
    }
    pages.push(readPage(name, content['PageContents'] as Node, pageHeight, masters));
  }
  if (!pages.length) throw new ImportError('The drawing has no foreground pages.');
  return { format: 'vsdx', pages };
}

function readPage(name: string, contents: Node, pageHeight: number, masters: Map<string, MasterInfo>): ImportedPage {
  const warnings: string[] = [];
  const shapes: ImportedShape[] = [];
  const connects = asArray((contents?.['Connects'] as Node | undefined)?.['Connect'] as Node[]);
  const connectorIds = new Set(connects.map((c) => String(c['FromSheet'])));
  const connectorLabels = new Map<string, string>();
  const connectorDashed = new Set<string>();
  const shapeIds = new Set<string>();
  /** Parts of a stencil icon → the icon. Connectors are often glued to a part. */
  const alias = new Map<string, string>();
  const aliasParts = (node: Node, to: string) => {
    for (const child of asArray((node['Shapes'] as Node | undefined)?.['Shape'] as Node[])) {
      alias.set(String(child['ID']), to);
      aliasParts(child, to);
    }
  };

  /** ox/oy = parent's bottom-left in page inches (Visio y-up). */
  const walk = (shape: Node, ox: number, oy: number, keptParent: string | null) => {
    const id = String(shape['ID']);
    const master = masters.get(String(shape['Master'] ?? ''));
    // instance cells override the master's cells
    const cells = new Map([...(master?.cells ?? []), ...cellsOf(shape)]);
    const masterName = master?.name ?? '';
    const nameU = String(shape['NameU'] ?? shape['Name'] ?? '');
    const stencil = `${masterName} ${nameU.replace(/\.\d+$/, '')}`;
    const label = shape['Text'] !== undefined ? cleanText(textOf(shape['Text'])) : (master?.text ?? '');
    const structure = userValue(shape, 'msvStructureType') || master?.structure || '';

    // 1-D shapes (connectors) are read from <Connects>; keep their text as the line label
    if (connectorIds.has(id) || cells.has('BeginX') || /connector/i.test(stencil)) {
      if (label) connectorLabels.set(id, label);
      if (Number(cells.get('LinePattern') ?? 1) > 1) connectorDashed.add(id);
      return;
    }

    const w = Number(cells.get('Width') ?? 0);
    const h = Number(cells.get('Height') ?? 0);
    const pinX = Number(cells.get('PinX') ?? 0);
    const pinY = Number(cells.get('PinY') ?? 0);
    const locX = Number(cells.get('LocPinX') ?? w / 2);
    const locY = Number(cells.get('LocPinY') ?? h / 2);
    const left = ox + pinX - locX;
    const bottom = oy + pinY - locY;
    const props = { ...(master?.props ?? {}), ...shapeData(shape) };
    const children = asArray((shape['Shapes'] as Node | undefined)?.['Shape'] as Node[]);
    const px = {
      x: left * PX_PER_INCH,
      y: (pageHeight - (bottom + h)) * PX_PER_INCH,
      w: (w || 1.75) * PX_PER_INCH,
      h: (h || 0.6) * PX_PER_INCH,
    };

    // A group without a master is a drawing group → container.
    // A group WITH a master is one stencil icon made of parts → one shape.
    // Visio "Container" shapes (Insert → Container) are boxes around shapes, not groups:
    // membership is worked out later from geometry.
    if (structure === 'Container' || (shape['Type'] === 'Group' && !shape['Master'] && children.length)) {
      shapes.push({
        sourceId: id,
        label,
        kind: 'container',
        type: containerType(label, stencil),
        typeSource: 'stencil',
        description: structure === 'Container' ? 'Visio container' : `Group of ${children.length} shapes`,
        ...px,
        parentSourceId: keptParent,
        props,
        assetHint: assetHintFrom(props),
      });
      shapeIds.add(id);
      if (structure === 'Container') aliasParts(shape, id);
      else for (const child of children) walk(child, left, bottom, id);
      return;
    }

    // a text box has text but no visible line and no fill
    const isText =
      !master &&
      !children.length &&
      !!label &&
      cells.get('LinePattern') === '0' &&
      (cells.get('FillPattern') ?? '0') === '0';
    const { type, source } = detectType(masterName, label || nameU);
    shapes.push({
      sourceId: id,
      label,
      kind: isText ? 'text' : 'shape',
      type,
      typeSource: source,
      description: masterName
        ? `Stencil "${masterName}"`
        : isText
          ? 'Text block'
          : label
            ? 'Shape with text, no stencil'
            : 'Shape without text or stencil',
      ...px,
      parentSourceId: keptParent,
      props,
      assetHint: assetHintFrom(props),
    });
    shapeIds.add(id);
    aliasParts(shape, id);
  };

  for (const shape of asArray((contents?.['Shapes'] as Node | undefined)?.['Shape'] as Node[])) walk(shape, 0, 0, null);

  // <Connect FromSheet=connector FromCell=BeginX|EndX ToSheet=shape>
  const ends = new Map<string, { from?: string; to?: string }>();
  for (const c of connects) {
    const conn = String(c['FromSheet']);
    const e = ends.get(conn) ?? {};
    const to = String(c['ToSheet']);
    const shapeId = alias.get(to) ?? to;
    if (c['FromCell'] === 'BeginX') e.from = shapeId;
    else if (c['FromCell'] === 'EndX') e.to = shapeId;
    ends.set(conn, e);
  }
  const connectors: ImportedConnector[] = [];
  let dangling = 0;
  for (const [id, e] of ends) {
    if (!e.from || !e.to || !shapeIds.has(e.from) || !shapeIds.has(e.to)) {
      dangling++;
      continue;
    }
    connectors.push({
      sourceId: id,
      from: e.from,
      to: e.to,
      label: connectorLabels.get(id) ?? '',
      dashed: connectorDashed.has(id),
    });
  }
  if (dangling)
    warnings.push(
      `${dangling} connector${dangling > 1 ? 's are' : ' is'} not glued to shapes at both ends and will be skipped.`,
    );
  return { name, shapes, connectors, warnings };
}
