import { dia, elementTools, highlighters, linkTools, util } from '@joint/core';
import {
  SCHEMA_VERSION,
  isContainerType,
  newId,
  primaryDataClass,
  shapeInfo,
  type ChangeKind,
  type Connector,
  type DiagramDoc,
  type Shape,
  type ShapeType,
} from '@adp/diagram-model';
import { ICONS, LOCK_ICON } from './icons';
import { AssetShape, ContainerShape, ResizeTool, cellNamespace, createLink, linkLabel } from './shapes';
import { buildDiagramCss, OVERLAY_CSS, readTokens, type TokenValue } from './theme';
import type { ConnectorPatch, DiagramEngine, EngineOptions, Selection, ShapePatch } from './types';

const GRID = 8;
const MIN_ZOOM = 0.2;
const MAX_ZOOM = 3;
/** Space kept inside a group around its children (top leaves room for the title). */
const GROUP_PADDING = { top: 48, left: 24, right: 24, bottom: 24 };
const CHANGE_DEBOUNCE_MS = 250;

const Z = { zone: 1, host: 2, link: 3, node: 4 } as const;
const zFor = (type: ShapeType) => (type === 'zone' ? Z.zone : type === 'host' ? Z.host : Z.node);
/** Nested zones must draw above their parent zone: add 0.05 per level (max ~19 levels stay below hosts). */
const zOf = (el: dia.Cell) => zFor(el.get('shapeType')) + Math.min(el.getAncestors().length, 19) * 0.05;
/** Users and internet/cloud are context, not inventory items. Groups are optional. */
const needsAsset = (t: ShapeType) => !isContainerType(t) && t !== 'user' && t !== 'cloud' && t !== 'link';
const snap = (v: number) => Math.round(v / GRID) * GRID;

const BAKED = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'opacity', 'font-family', 'text-decoration'];

/**
 * Copies the computed colours of every shape part into plain SVG attributes on the
 * clone. Office, Inkscape and other viewers have weak CSS support; with this the
 * exported file looks right even if they ignore the <style> block.
 * Call before changing the clone's structure: it pairs nodes by order.
 */
function bakeStyles(live: SVGSVGElement, clone: SVGSVGElement) {
  // shape parts only: not <g>/<defs> containers (paper layers also carry joint-selector)
  const sel = '.joint-cell, [joint-selector]:not(g, defs)';
  const from = live.querySelectorAll<SVGElement>(sel);
  const to = clone.querySelectorAll<SVGElement>(sel);
  from.forEach((el, i) => {
    const cs = getComputedStyle(el);
    const target = to[i];
    if (el.classList.contains('joint-cell')) {
      if (cs.opacity !== '1') target.setAttribute('opacity', cs.opacity);
      return;
    }
    for (const prop of BAKED) {
      const v = cs.getPropertyValue(prop);
      if (v && v !== 'none' && !(prop === 'opacity' && v === '1')) target.setAttribute(prop, v);
      else if (v === 'none' && prop !== 'text-decoration') target.setAttribute(prop, 'none');
    }
  });
}

function injectCss() {
  if (typeof document === 'undefined' || document.getElementById('adp-overlay-css')) return;
  const style = document.createElement('style');
  style.id = 'adp-overlay-css';
  style.textContent = OVERLAY_CSS;
  document.head.appendChild(style);
}

/**
 * DiagramEngine on top of @joint/core (MPL-2.0, open source).
 * All JointJS knowledge stays in this file and shapes.ts.
 */
export class JointDiagramEngine implements DiagramEngine {
  private readonly graph: dia.Graph;
  private readonly paper: dia.Paper;
  private readonly host: HTMLElement;
  private readonly opt: EngineOptions;
  /** Colours for things CSS can't reach (JointJS options, tool markup). Read once at start. */
  private readonly tok: TokenValue;

  private readOnly: boolean;
  private silent = false;
  private selection: Selection = null;
  private marks: Record<string, ChangeKind> = {};
  private pan: { x: number; y: number; tx: number; ty: number } | null = null;
  private readonly emitChange: () => void;
  private readonly onWheel: (e: WheelEvent) => void;

  constructor(opt: EngineOptions) {
    injectCss();
    this.opt = opt;
    this.readOnly = !!opt.readOnly;

    this.host = document.createElement('div');
    this.host.className = 'adp-paper';
    this.host.style.cssText = 'position:absolute;inset:0;';
    opt.container.appendChild(this.host);
    this.tok = readTokens(this.host);
    const accent = this.tok('--diagram-selection');

    this.graph = new dia.Graph({}, { cellNamespace });
    this.paper = new dia.Paper({
      el: this.host,
      model: this.graph,
      cellViewNamespace: cellNamespace,
      width: '100%',
      height: '100%',
      gridSize: GRID,
      drawGrid: { name: 'dot', args: { color: this.tok('--diagram-grid'), thickness: 1.2 } },
      background: { color: this.tok('--diagram-canvas-bg') },
      async: false,
      sorting: dia.Paper.sorting.APPROX,
      clickThreshold: 4,
      // groups
      embeddingMode: true,
      validateEmbedding: (childView, parentView) => this.canEmbed(childView.model, parentView.model),
      // connections
      linkPinning: false,
      snapLinks: { radius: 24 },
      markAvailable: true,
      defaultLink: () => createLink(newId()),
      // manhattan routes around shapes; groups are not obstacles (links go in and out of them)
      defaultRouter: {
        name: 'manhattan',
        args: { step: GRID, padding: 16, excludeTypes: ['adp.Container'], maximumLoops: 2000 },
      },
      defaultConnector: { name: 'rounded', args: { radius: 8 } },
      defaultConnectionPoint: { name: 'boundary', args: { offset: 2 } },
      validateConnection: (sourceView, _sm, targetView) =>
        sourceView !== targetView && targetView.model.isElement() && !targetView.model.get('ghost'),
      interactive: (cellView) => {
        if (this.readOnly || cellView.model.get('ghost')) return false;
        return { labelMove: false, linkMove: false };
      },
      highlighting: {
        embedding: {
          name: 'mask',
          options: { padding: 4, attrs: { stroke: accent, 'stroke-width': 3, 'stroke-linejoin': 'round' } },
        },
      },
    });

    this.emitChange = util.debounce(() => {
      if (!this.silent) this.opt.onChange?.(this.toDoc());
    }, CHANGE_DEBOUNCE_MS);

    this.bindGraph();
    this.bindPaper();

    this.onWheel = (e: WheelEvent) => this.handleWheel(e);
    this.host.addEventListener('wheel', this.onWheel, { passive: false });
  }

  // ---------------------------------------------------------------- document

  load(doc: DiagramDoc, opt: { ghostIds?: string[] } = {}): void {
    const ghosts = new Set(opt.ghostIds ?? []);
    this.silent = true;
    this.select(null);
    this.paper.freeze();
    try {
      // containers first so children render on top
      const ordered = [...doc.shapes].sort((a, b) => zFor(a.type) - zFor(b.type));
      const cells: dia.Cell[] = ordered.map((s) => this.createElement(s, ghosts.has(s.id)));
      for (const c of doc.connectors) cells.push(this.createLinkFrom(c, ghosts.has(c.id)));
      this.graph.resetCells(cells);
      for (const s of doc.shapes) {
        if (!s.parentId) continue;
        const parent = this.graph.getCell(s.parentId);
        const child = this.graph.getCell(s.id);
        if (parent && child) parent.embed(child);
      }
      this.normalizeZ();
    } finally {
      this.paper.unfreeze();
      this.silent = false;
    }
    this.applyDecor();
    this.applyMarks();
  }

  toDoc(): DiagramDoc {
    const shapes: Shape[] = this.graph
      .getElements()
      .filter((el) => !el.get('ghost'))
      .map((el) => {
        const { x, y } = el.position();
        const { width, height } = el.size();
        return {
          id: String(el.id),
          type: el.get('shapeType') as ShapeType,
          x: Math.round(x),
          y: Math.round(y),
          w: Math.round(width),
          h: Math.round(height),
          label: el.get('docLabel') ?? '',
          assetId: el.get('assetId') ?? null,
          parentId: el.parent() ? String(el.parent()) : null,
          ...(el.get('linkId') && { linkId: String(el.get('linkId')) }),
        };
      });
    const connectors: Connector[] = this.graph
      .getLinks()
      .filter((l) => !l.get('ghost') && l.source().id && l.target().id)
      .map((l) => ({
        id: String(l.id),
        sourceId: String(l.source().id),
        targetId: String(l.target().id),
        label: l.get('docLabel') ?? '',
        style: l.get('connStyle') ?? 'solid',
        vertices: (l.vertices() ?? []).map((v) => ({ x: Math.round(v.x), y: Math.round(v.y) })),
      }));
    return { schemaVersion: SCHEMA_VERSION, shapes, connectors };
  }

  // ------------------------------------------------------------------ modes

  setReadOnly(readOnly: boolean): void {
    this.readOnly = readOnly;
    this.renderSelection();
  }

  setMarks(marks: Record<string, ChangeKind>): void {
    this.marks = marks;
    this.applyMarks();
  }

  setPrivacy(on: boolean): void {
    this.host.classList.toggle('adp-privacy', on);
  }

  refreshAssets(): void {
    for (const el of this.graph.getElements()) this.renderElementText(el);
    this.applyDecor();
  }

  // ---------------------------------------------------------------- editing

  addShapeAtClientPoint(type: ShapeType, clientX: number, clientY: number, assetId: string | null = null): string {
    const p = this.paper.clientToLocalPoint(clientX, clientY);
    const info = shapeInfo(type);
    const shape: Shape = {
      id: newId(),
      type,
      x: snap(p.x - info.w / 2),
      y: snap(p.y - info.h / 2),
      w: info.w,
      h: info.h,
      label: assetId ? '' : info.label,
      assetId,
      parentId: null,
    };
    const el = this.createElement(shape, false);
    this.graph.addCell(el);

    // dropped on a group? put it inside
    if (!isContainerType(type)) {
      const parent = this.graph
        .findElementsAtPoint(p)
        .filter((c) => c !== el && this.canEmbed(el, c))
        .sort((a, b) => (b.get('z') ?? 0) - (a.get('z') ?? 0))[0];
      if (parent) {
        parent.embed(el);
        this.fitGroup(parent);
      }
    }
    this.decorate(el);
    this.select({ kind: 'shape', id: shape.id });
    return shape.id;
  }

  addShapeAtCenter(type: ShapeType, assetId: string | null = null): string {
    const rect = this.host.getBoundingClientRect();
    // small cascade so repeated clicks do not stack shapes exactly
    const n = this.graph.getElements().length % 6;
    const step = 24 * this.getZoom();
    return this.addShapeAtClientPoint(
      type,
      rect.left + rect.width / 2 + n * step,
      rect.top + rect.height / 2 + n * step,
      assetId,
    );
  }

  updateShape(id: string, patch: ShapePatch): void {
    const el = this.graph.getCell(id);
    if (!el?.isElement()) return;
    if (patch.type !== undefined) el.set('shapeType', patch.type);
    if (patch.label !== undefined) el.set('docLabel', patch.label);
    if (patch.assetId !== undefined) el.set('assetId', patch.assetId);
    if (patch.linkId !== undefined) el.set('linkId', patch.linkId || undefined);
    this.renderElementText(el);
    this.decorate(el);
  }

  updateConnector(id: string, patch: ConnectorPatch): void {
    const link = this.graph.getCell(id);
    if (!link?.isLink()) return;
    if (patch.label !== undefined) {
      link.set('docLabel', patch.label);
      link.labels(patch.label ? [linkLabel(patch.label)] : []);
    }
    if (patch.style !== undefined) {
      link.set('connStyle', patch.style);
      link.attr('line/strokeDasharray', patch.style === 'dashed' ? '6 4' : null);
    }
  }

  removeSelected(): void {
    if (this.readOnly || !this.selection) return;
    const cell = this.graph.getCell(this.selection.id);
    this.select(null);
    // removing a group keeps its children
    if (cell?.isElement()) for (const child of cell.getEmbeddedCells()) cell.unembed(child);
    cell?.remove();
  }

  select(sel: Selection): void {
    if (sel && !this.graph.getCell(sel.id)) sel = null;
    const same = sel?.id === this.selection?.id;
    this.selection = sel;
    this.renderSelection();
    if (!same) this.opt.onSelect?.(sel);
  }

  getSelection(): Selection {
    return this.selection;
  }

  // ------------------------------------------------------------------- view

  zoomBy(factor: number): void {
    const { width, height } = this.host.getBoundingClientRect();
    const rect = this.host.getBoundingClientRect();
    const center = this.paper.clientToLocalPoint(rect.left + width / 2, rect.top + height / 2);
    this.zoomAt(this.getZoom() * factor, center);
  }

  zoomToFit(): void {
    if (!this.graph.getCells().length) {
      this.paper.scale(1);
      this.paper.translate(0, 0);
    } else {
      this.paper.transformToFitContent({
        padding: 48,
        minScale: MIN_ZOOM,
        maxScale: 1,
        useModelGeometry: true,
        horizontalAlign: 'middle',
        verticalAlign: 'middle',
      });
    }
    this.opt.onZoom?.(this.getZoom());
  }

  getZoom(): number {
    return this.paper.scale().sx;
  }

  // ----------------------------------------------------------------- export

  exportSVG(): string {
    const prevSel = this.selection;
    this.select(null);
    const bbox = this.graph.getBBox() ?? { x: 0, y: 0, width: 100, height: 100 };
    const pad = 24;
    const x = bbox.x - pad;
    const y = bbox.y - pad;
    const w = bbox.width + pad * 2;
    const h = bbox.height + pad * 2;

    const svg = this.paper.svg.cloneNode(true) as SVGSVGElement;
    bakeStyles(this.paper.svg, svg);
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    svg.setAttribute('viewBox', `${x} ${y} ${w} ${h}`);
    svg.setAttribute('width', String(Math.ceil(w)));
    svg.setAttribute('height', String(Math.ceil(h)));
    svg.removeAttribute('style');
    // drop pan/zoom, tools and selection
    svg.querySelectorAll('.joint-layers, .joint-viewport').forEach((n) => n.removeAttribute('transform'));
    svg.querySelectorAll('.joint-grid-layer, .joint-tools-layer, .joint-tools').forEach((n) => n.remove());
    // the "not linked" dot is an editor hint, not part of the picture
    svg.querySelectorAll('.adp-unlinked').forEach((n) => n.classList.remove('adp-unlinked'));
    svg.querySelectorAll('[joint-selector="warn"]').forEach((n) => n.remove());

    const classes = ['adp-paper', this.host.classList.contains('adp-privacy') ? 'adp-privacy' : ''].join(' ');
    svg.setAttribute('class', classes.trim());
    const ns = 'http://www.w3.org/2000/svg';
    const style = document.createElementNS(ns, 'style');
    // no page around an exported file, so write plain values instead of var()
    const t = readTokens(this.host);
    style.textContent = buildDiagramCss(t);
    const bg = document.createElementNS(ns, 'rect');
    bg.setAttribute('x', String(x));
    bg.setAttribute('y', String(y));
    bg.setAttribute('width', String(w));
    bg.setAttribute('height', String(h));
    bg.setAttribute('fill', t('--diagram-export-bg'));
    svg.insertBefore(bg, svg.firstChild);
    svg.insertBefore(style, svg.firstChild);

    this.select(prevSel);
    return new XMLSerializer().serializeToString(svg);
  }

  async exportPNG(scale = 2): Promise<Blob> {
    const svgText = this.exportSVG();
    const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
    const w = Number(doc.documentElement.getAttribute('width'));
    const h = Number(doc.documentElement.getAttribute('height'));
    const url = URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' }));
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = () => reject(new Error('Could not render the diagram image'));
        i.src = url;
      });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(w * scale);
      canvas.height = Math.ceil(h * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas is not available');
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0, w, h);
      return await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG export failed'))), 'image/png'),
      );
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  destroy(): void {
    this.host.removeEventListener('wheel', this.onWheel);
    this.paper.remove();
    this.graph.off();
    this.host.remove();
  }

  // ============================================================== internals

  private createElement(s: Shape, ghost: boolean): dia.Element {
    const Ctor = isContainerType(s.type) ? ContainerShape : AssetShape;
    const el = new Ctor({
      id: s.id,
      position: { x: s.x, y: s.y },
      size: { width: s.w, height: s.h },
      z: zFor(s.type),
      shapeType: s.type,
      assetId: s.assetId,
      linkId: s.linkId,
      docLabel: s.label,
      ghost,
    });
    this.renderElementText(el);
    return el;
  }

  private createLinkFrom(c: Connector, ghost: boolean): dia.Link {
    const link = createLink(c.id);
    // removed (ghost) links sit under live ones so added links stay readable
    link.set({ docLabel: c.label, connStyle: c.style, ghost, z: ghost ? Z.link - 0.5 : Z.link });
    link.source({ id: c.sourceId });
    link.target({ id: c.targetId });
    if (c.vertices.length) link.vertices(c.vertices);
    if (c.label) link.labels([linkLabel(c.label)]);
    if (c.style === 'dashed') link.attr('line/strokeDasharray', '6 4');
    return link;
  }

  /** Label/sub-label/icon come from the asset when linked, else from the shape. */
  private renderElementText(el: dia.Element) {
    const type = el.get('shapeType') as ShapeType;
    if (type === 'link') return this.renderLinkText(el);
    const assetId = el.get('assetId') as string | null;
    const asset = assetId ? this.opt.resolveAsset(assetId) : undefined;
    const label = asset?.name ?? (el.get('docLabel') || shapeInfo(type).label);
    const sublabel = assetId ?? (needsAsset(type) ? 'Not linked' : '');
    const container = isContainerType(type);
    el.attr({
      icon: { d: ICONS[type] },
      // no second line: centre the name
      label: { text: label, y: container ? 21 : sublabel ? 'calc(h/2-8)' : 'calc(h/2)' },
      sublabel: { text: sublabel },
    });
  }

  /** Diagram link: target name, and its location (or "no access"). */
  private renderLinkText(el: dia.Element) {
    const linkId = el.get('linkId') as string | undefined;
    const ref = linkId ? this.opt.resolveLink?.(linkId) : undefined;
    const label = el.get('docLabel') || ref?.name || (!linkId ? 'Choose a diagram' : ref ? 'Diagram not found' : 'Diagram link');
    const sublabel = !linkId
      ? 'Diagram link'
      : !ref
        ? ''
        : !ref.name
          ? 'Missing'
          : ref.accessible
            ? `→ ${ref.location ?? ''}`
            : (ref.location ?? '');
    el.attr({
      // a lock instead of the chain: outside the user's locations, cannot be opened
      icon: { d: ref && ref.name && !ref.accessible ? LOCK_ICON : ICONS.link },
      label: { text: label, y: sublabel ? 'calc(h/2-8)' : 'calc(h/2)' },
      sublabel: { text: sublabel },
    });
  }

  /** Classes for data class (privacy view) and "not linked" dot. */
  private decorate(el: dia.Element) {
    const view = this.paper.findViewByModel(el);
    if (!view) return;
    dia.HighlighterView.remove(view, 'dc');
    dia.HighlighterView.remove(view, 'unlinked');
    dia.HighlighterView.remove(view, 'linkshape');
    const type = el.get('shapeType') as ShapeType;
    if (type === 'link') {
      const linkId = el.get('linkId') as string | undefined;
      const ref = linkId ? this.opt.resolveLink?.(linkId) : undefined;
      const cls = !linkId || (ref && !ref.name) ? 'adp-linkshape adp-unlinked' : ref && !ref.accessible ? 'adp-linkshape adp-locked' : 'adp-linkshape';
      highlighters.addClass.add(view, 'root', 'linkshape', { className: cls });
      return;
    }
    const assetId = el.get('assetId') as string | null;
    const asset = assetId ? this.opt.resolveAsset(assetId) : undefined;
    const dc = asset ? primaryDataClass(asset.dataClasses) : null;
    if (dc) highlighters.addClass.add(view, 'root', 'dc', { className: `adp-dc-${dc}` });
    if (needsAsset(type) && (!assetId || !asset)) {
      highlighters.addClass.add(view, 'root', 'unlinked', { className: 'adp-unlinked' });
    }
  }

  private applyDecor() {
    for (const el of this.graph.getElements()) this.decorate(el);
  }

  private applyMarks() {
    dia.HighlighterView.removeAll(this.paper, 'mark');
    for (const [id, kind] of Object.entries(this.marks)) {
      const cell = this.graph.getCell(id);
      if (!cell) continue;
      const view = this.paper.findViewByModel(cell);
      if (view) highlighters.addClass.add(view, 'root', 'mark', { className: `adp-mark-${kind}` });
    }
  }

  private renderSelection() {
    this.paper.removeTools();
    dia.HighlighterView.removeAll(this.paper, 'selection');
    const sel = this.selection;
    if (!sel) return;
    const cell = this.graph.getCell(sel.id);
    if (!cell) return;
    const view = this.paper.findViewByModel(cell);
    if (!view) return;

    const accent = this.tok('--diagram-selection');
    const onAccent = this.tok('--diagram-on-selection');
    if (cell.isElement()) {
      highlighters.mask.add(view, 'body', 'selection', {
        padding: 4,
        layer: dia.Paper.Layers.FRONT,
        attrs: { stroke: accent, 'stroke-width': 2, 'stroke-linejoin': 'round' },
      });
      if (this.readOnly || cell.get('ghost')) return;
      const tools: dia.ToolView[] = [
        new elementTools.Connect({
          x: '100%',
          y: '50%',
          offset: { x: 16 },
          magnet: 'body',
          markup: util.svg /* xml */ `
            <circle r="9" fill="${accent}" stroke="${onAccent}" stroke-width="2" cursor="crosshair"/>
            <path d="M -4 0 H 4 M 0 -4 V 4" stroke="${onAccent}" stroke-width="2" pointer-events="none"/>
          `,
        }),
        new elementTools.Remove({ x: '100%', y: 0, offset: { x: 4, y: -4 } }),
      ];
      if (isContainerType(cell.get('shapeType'))) {
        tools.push(
          new ResizeTool({
            handleAttributes: { fill: onAccent, stroke: accent, 'stroke-width': 2, cursor: 'nwse-resize' },
          }),
        );
      }
      view.addTools(new dia.ToolsView({ tools }));
    } else {
      highlighters.mask.add(view, 'line', 'selection', {
        padding: 2,
        attrs: { stroke: accent, 'stroke-width': 2, 'stroke-opacity': 0.35 },
      });
      if (this.readOnly || cell.get('ghost')) return;
      view.addTools(
        new dia.ToolsView({
          tools: [
            new linkTools.Vertices({ redundancyRemoval: true }),
            new linkTools.SourceArrowhead(),
            new linkTools.TargetArrowhead(),
            new linkTools.Remove({ distance: '50%' }),
          ],
        }),
      );
    }
  }

  private normalizeZ() {
    for (const el of this.graph.getElements()) {
      const z = zOf(el);
      if (el.get('z') !== z) el.set('z', z);
    }
  }

  private canEmbed(child: dia.Cell, parent: dia.Cell): boolean {
    if (!child.isElement() || !parent.isElement()) return false;
    const pType = parent.get('shapeType') as ShapeType;
    const cType = child.get('shapeType') as ShapeType;
    if (!isContainerType(pType) || parent.get('ghost')) return false;
    if (pType === 'host') return !isContainerType(cType); // a host holds VMs/apps, not groups
    return true; // zones hold anything, including other zones (DC › network zone › subnet)
  }

  private fitGroup(group: dia.Element) {
    group.fitToChildren({ padding: GROUP_PADDING, expandOnly: true });
  }

  private zoomAt(scale: number, point: { x: number; y: number }) {
    const s = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, scale));
    this.paper.scaleUniformAtPoint(s, point);
    this.opt.onZoom?.(s);
  }

  private handleWheel(e: WheelEvent) {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      // pinch on trackpads also arrives as ctrl+wheel
      const factor = Math.exp(-e.deltaY * 0.0015);
      this.zoomAt(this.getZoom() * factor, this.paper.clientToLocalPoint(e.clientX, e.clientY));
    } else {
      const { tx, ty } = this.paper.translate();
      this.paper.translate(tx - e.deltaX, ty - e.deltaY);
    }
  }

  private bindGraph() {
    // selection and hover never change the model, so every event here is a real edit
    this.graph.on('add remove change', () => {
      if (!this.silent) this.emitChange();
    });

    // groups grow to keep their children inside
    this.graph.on('change:position', (cell: dia.Cell, _pos: unknown, opt: { translateBy?: string }) => {
      if (this.silent || opt?.translateBy) return;
      const parentId = cell.parent();
      const parent = parentId ? this.graph.getCell(parentId) : null;
      if (parent?.isElement()) this.fitGroup(parent);
    });
    this.graph.on('change:parent', (cell: dia.Cell) => {
      if (this.silent) return;
      const parentId = cell.parent();
      const parent = parentId ? this.graph.getCell(parentId) : null;
      if (parent?.isElement()) this.fitGroup(parent);
    });
    this.graph.on('remove', (cell: dia.Cell) => {
      if (this.selection?.id === cell.id) this.select(null);
    });
  }

  private bindPaper() {
    const p = this.paper;
    p.on('element:pointerclick', (view: dia.ElementView) => this.select({ kind: 'shape', id: String(view.model.id) }));
    p.on('link:pointerclick', (view: dia.LinkView) => this.select({ kind: 'connector', id: String(view.model.id) }));
    p.on('link:connect', (view: dia.LinkView) => this.select({ kind: 'connector', id: String(view.model.id) }));
    p.on('blank:pointerclick', () => this.select(null));

    // pan by dragging empty canvas
    p.on('blank:pointerdown', (evt: dia.Event) => {
      const { tx, ty } = p.translate();
      this.pan = { x: evt.clientX ?? 0, y: evt.clientY ?? 0, tx, ty };
      this.host.style.cursor = 'grabbing';
    });
    p.on('blank:pointermove', (evt: dia.Event) => {
      if (!this.pan) return;
      p.translate(this.pan.tx + (evt.clientX ?? 0) - this.pan.x, this.pan.ty + (evt.clientY ?? 0) - this.pan.y);
    });
    p.on('blank:pointerup', () => {
      this.pan = null;
      this.host.style.cursor = '';
    });

    p.on('element:pointerup', (view: dia.ElementView) => {
      // embedding mode raises z while dragging; groups must stay under their children
      this.normalizeZ();
      // tools disappear when the view re-renders (e.g. after resize); put them back
      if (this.selection?.id === view.model.id) this.renderSelection();
    });
  }
}
