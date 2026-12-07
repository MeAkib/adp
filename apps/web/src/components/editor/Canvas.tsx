'use client';

import { useEffect, useRef } from 'react';

import {
  JointDiagramEngine,
  type AssetDisplay,
  type DiagramEngine,
  type EngineCallbacks,
  type LinkDisplay,
} from '@adp/diagram-engine';
import type { ShapeType } from '@adp/diagram-model';

import styles from './Canvas.module.css';

export const DND_MIME = 'application/x-adp-shape';
export interface DragPayload {
  type: ShapeType;
  assetId?: string | null;
}

interface Props extends EngineCallbacks {
  readOnly: boolean;
  resolveAsset: (id: string) => AssetDisplay | undefined;
  resolveLink: (diagramId: string) => LinkDisplay | undefined;
  onReady: (engine: DiagramEngine | null) => void;
  children?: React.ReactNode;
}

/**
 * Hosts the diagram engine. The engine is created once; callbacks go through
 * a ref so React re-renders never re-create the paper.
 */
export function Canvas({ readOnly, resolveAsset, resolveLink, onReady, onChange, onSelect, onZoom, children }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<DiagramEngine | null>(null);
  const cb = useRef({ onChange, onSelect, onZoom, resolveAsset, resolveLink, onReady });
  cb.current = { onChange, onSelect, onZoom, resolveAsset, resolveLink, onReady };

  useEffect(() => {
    if (!hostRef.current) return;
    const engine = new JointDiagramEngine({
      container: hostRef.current,
      readOnly: true,
      resolveAsset: (id) => cb.current.resolveAsset(id),
      resolveLink: (id) => cb.current.resolveLink(id),
      onChange: (doc) => cb.current.onChange?.(doc),
      onSelect: (sel) => cb.current.onSelect?.(sel),
      onZoom: (z) => cb.current.onZoom?.(z),
    });
    engineRef.current = engine;
    cb.current.onReady(engine);
    return () => {
      cb.current.onReady(null);
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  function onDrop(e: React.DragEvent) {
    const raw = e.dataTransfer.getData(DND_MIME);
    if (!raw || readOnly || !engineRef.current) return;
    e.preventDefault();
    const payload = JSON.parse(raw) as DragPayload;
    engineRef.current.addShapeAtClientPoint(payload.type, e.clientX, e.clientY, payload.assetId ?? null);
  }

  return (
    <div
      className={styles.canvas}
      onDragOver={(e) => {
        if (!readOnly && e.dataTransfer.types.includes(DND_MIME)) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
        }
      }}
      onDrop={onDrop}
    >
      <div ref={hostRef} className={styles.paperHost} data-testid="diagram-canvas" />
      {children}
    </div>
  );
}
