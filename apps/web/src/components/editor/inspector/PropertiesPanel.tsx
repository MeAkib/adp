import type { Selection } from '@adp/diagram-engine';
import type { Asset, AssetEdits, DiagramDoc } from '@adp/diagram-model';

import type { DiagramRecord } from '@/lib/repo';

import { ConnectorProps } from './ConnectorProps';
import { DiagramProps } from './DiagramProps';
import { ShapeProps } from './ShapeProps';

import type { ConnectorPatch, OnSelect, ShapePatch } from './types';

/** Properties of the selected shape or connection; the diagram itself when nothing is selected. */
export function PropertiesPanel(p: {
  record: DiagramRecord;
  doc: DiagramDoc;
  selection: Selection;
  editable: boolean;
  assets: Asset[];
  assetEdits: AssetEdits;
  onShapeChange: (id: string, patch: ShapePatch) => void;
  onConnectorChange: (id: string, patch: ConnectorPatch) => void;
  onAssetAttr: (assetId: string, key: string, value: string) => void;
  onSelect: OnSelect;
}) {
  const sel = p.selection;
  if (sel?.kind === 'shape') {
    const shape = p.doc.shapes.find((s) => s.id === sel.id);
    if (shape) {
      return (
        <ShapeProps
          diagramId={p.record.id}
          shape={shape}
          doc={p.doc}
          assets={p.assets}
          assetEdits={p.assetEdits}
          editable={p.editable}
          onChange={(patch) => p.onShapeChange(shape.id, patch)}
          onAssetAttr={p.onAssetAttr}
        />
      );
    }
  }
  if (sel?.kind === 'connector') {
    const connector = p.doc.connectors.find((x) => x.id === sel.id);
    if (connector) {
      return (
        <ConnectorProps
          connector={connector}
          doc={p.doc}
          assets={p.assets}
          editable={p.editable}
          onChange={(patch) => p.onConnectorChange(connector.id, patch)}
        />
      );
    }
  }
  return <DiagramProps record={p.record} doc={p.doc} onSelect={p.onSelect} />;
}
