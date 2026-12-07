import type { ChangeKind, Connector, DataClass, DiagramDoc, Shape, ShapeType } from '@adp/diagram-model';

/** What the engine needs to know about an asset to draw it. */
export interface AssetDisplay {
  id: string;
  name: string;
  dataClasses: DataClass[];
}

/** What the engine needs to know about a diagram that a link shape points to. */
export interface LinkDisplay {
  /** Null = the diagram no longer exists. */
  name: string | null;
  location: string | null;
  /** False = outside the user's locations (drawn as a locked card). */
  accessible: boolean;
}

export type Selection = { kind: 'shape'; id: string } | { kind: 'connector'; id: string } | null;

export interface EngineCallbacks {
  /** Debounced. Fires after the user changes the diagram (not after load()). */
  onChange?: (doc: DiagramDoc) => void;
  onSelect?: (sel: Selection) => void;
  onZoom?: (scale: number) => void;
}

export interface EngineOptions extends EngineCallbacks {
  /** Element the paper is mounted into. Must have a size. */
  container: HTMLElement;
  readOnly?: boolean;
  resolveAsset: (assetId: string) => AssetDisplay | undefined;
  /** Target of a `link` shape. Undefined = not loaded yet. */
  resolveLink?: (diagramId: string) => LinkDisplay | undefined;
}

export type ShapePatch = Partial<Pick<Shape, 'type' | 'label' | 'assetId' | 'linkId'>>;
export type ConnectorPatch = Partial<Pick<Connector, 'label' | 'style'>>;

/**
 * The contract the UI talks to. The app never imports JointJS directly,
 * so the rendering engine can be replaced without touching the UI.
 */
export interface DiagramEngine {
  /** Replace everything on the canvas. Does not fire onChange. */
  load(doc: DiagramDoc, opt?: { ghostIds?: string[] }): void;
  toDoc(): DiagramDoc;

  setReadOnly(readOnly: boolean): void;
  /** Change marks for review/compare. Pass {} to clear. */
  setMarks(marks: Record<string, ChangeKind>): void;
  setPrivacy(on: boolean): void;
  /** Re-read asset names/data classes and link targets (after they load or change). */
  refreshAssets(): void;

  /** Create a shape centred at a client (screen) point. Returns its id. */
  addShapeAtClientPoint(type: ShapeType, clientX: number, clientY: number, assetId?: string | null): string;
  /** Create a shape in the middle of the visible area (click / keyboard add). */
  addShapeAtCenter(type: ShapeType, assetId?: string | null): string;
  updateShape(id: string, patch: ShapePatch): void;
  updateConnector(id: string, patch: ConnectorPatch): void;
  removeSelected(): void;
  select(sel: Selection): void;
  getSelection(): Selection;

  zoomBy(factor: number): void;
  zoomToFit(): void;
  getZoom(): number;

  exportSVG(): string;
  exportPNG(scale?: number): Promise<Blob>;

  destroy(): void;
}
