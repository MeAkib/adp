'use client';

import { useState } from 'react';

import { shapeInfo, type Asset, type DiagramDoc, type Shape } from '@adp/diagram-model';

import { Icon } from '@/components/Icon';

import styles from './inspector.module.css';

/** "Not linked" notice plus a search for a free asset of the same type. */
export function AssetLinker(p: {
  shape: Shape;
  doc: DiagramDoc;
  assets: Asset[];
  editable: boolean;
  onLink: (assetId: string) => void;
}) {
  const [linking, setLinking] = useState(false);
  const [query, setQuery] = useState('');
  const usedIds = new Set(p.doc.shapes.map((s) => s.assetId).filter(Boolean));
  const q = query.toLowerCase();
  const candidates = p.assets.filter(
    (a) =>
      !a.restricted &&
      a.type === p.shape.type &&
      !usedIds.has(a.id) &&
      (!q || a.name.toLowerCase().includes(q) || a.id.toLowerCase().includes(q)),
  );

  return (
    <div className={styles.linkBox}>
      <p className={styles.hint}>
        <Icon name="alert" size={14} /> Not linked. Link it so the diagram stays in sync with the inventory.
      </p>
      {p.editable &&
        (linking ? (
          <>
            <input
              className="ui-input"
              placeholder={`Search ${shapeInfo(p.shape.type).label.toLowerCase()} assets`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus
            />
            <ul className={styles.linkList}>
              {candidates.map((a) => (
                <li key={a.id}>
                  <button
                    onClick={() => {
                      p.onLink(a.id);
                      setLinking(false);
                    }}
                  >
                    <strong>{a.name}</strong> <span className="ui-mono">{a.id}</span>
                  </button>
                </li>
              ))}
              {candidates.length === 0 && <li className={styles.hint}>No free assets of this type.</li>}
            </ul>
          </>
        ) : (
          <button className="ui-btn" onClick={() => setLinking(true)}>
            <Icon name="link" /> Link asset
          </button>
        ))}
    </div>
  );
}
