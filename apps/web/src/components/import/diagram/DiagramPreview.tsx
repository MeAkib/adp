'use client';

import { useEffect, useRef } from 'react';

import { JointDiagramEngine, type DiagramEngine } from '@adp/diagram-engine';
import type { Asset, ChangeKind, DiagramDoc } from '@adp/diagram-model';

import styles from './diagram-import.module.css';

interface Props {
  doc: DiagramDoc;
  assets: Asset[];
  /** Shape ids to highlight (e.g. items still waiting for review). */
  marks?: Record<string, ChangeKind>;
}

/** Read-only canvas showing exactly what will be saved. */
export default function DiagramPreview({ doc, assets, marks = {} }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<DiagramEngine | null>(null);
  const assetsRef = useRef(assets);
  assetsRef.current = assets;

  useEffect(() => {
    if (!host.current) return;
    const e = new JointDiagramEngine({
      container: host.current,
      readOnly: true,
      resolveAsset: (id) => assetsRef.current.find((a) => a.id === id),
    });
    engine.current = e;
    return () => {
      e.destroy();
      engine.current = null;
    };
  }, []);

  useEffect(() => {
    const e = engine.current;
    if (!e) return;
    e.load(doc);
    e.setMarks(marks);
    e.zoomToFit();
  }, [doc, marks]);

  return <div ref={host} className={styles.preview} aria-label="Preview of the imported diagram" />;
}
