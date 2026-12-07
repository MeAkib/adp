import type { ShapeType } from '@adp/diagram-model';

export type DiagramFormat = 'drawio' | 'vsdx';

/** Why a shape was given its type. "stencil" is reliable; the others need a human look. */
export type TypeSource = 'stencil' | 'label' | 'default';

/** What kind of thing the source item is (drives the default action). */
export type SourceKind = 'shape' | 'container' | 'text' | 'image';

/**
 * One shape read from a source file, in the source's own coordinates converted to px.
 * Positions are absolute (children of groups are already resolved).
 */
export interface ImportedShape {
  sourceId: string;
  label: string;
  kind: SourceKind;
  type: ShapeType;
  typeSource: TypeSource;
  /** Short note for the review list, e.g. "Generic rectangle with text". */
  description: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Source id of the containing group, if the group is kept as a container. */
  parentSourceId: string | null;
  /** Shape data / custom properties from the file (Visio "Shape Data", draw.io "Edit Data"). */
  props: Record<string, string>;
  /** Asset id found in shape data, if any. */
  assetHint: string | null;
}

export interface ImportedConnector {
  sourceId: string;
  from: string;
  to: string;
  label: string;
  dashed: boolean;
}

export interface ImportedPage {
  name: string;
  shapes: ImportedShape[];
  connectors: ImportedConnector[];
  /** Things we could not read (shown to the user, never silently dropped). */
  warnings: string[];
}

export interface ImportedDiagram {
  format: DiagramFormat;
  pages: ImportedPage[];
}

export class ImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImportError';
  }
}
