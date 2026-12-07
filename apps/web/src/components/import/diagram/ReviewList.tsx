'use client';

import { useState } from 'react';

import type { AssetMatch, ImportedPage, ShapeDecision } from '@adp/diagram-import';
import type { Asset } from '@adp/diagram-model';

import shared from '@/components/import/import.module.css';

import styles from './diagram-import.module.css';
import { ReviewItem } from './ReviewItem';

/** Shapes that need a decision (or all of them, with the toggle). */
export function ReviewList(p: {
  page: ImportedPage;
  decisions: Record<string, ShapeDecision>;
  matches: Map<string, AssetMatch>;
  reviewIds: Set<string>;
  resolved: Set<string>;
  assets: Asset[];
  usedAssets: Set<string | null>;
  onDecide: (id: string, patch: Partial<ShapeDecision>) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const total = p.page.shapes.length;
  const rows = p.page.shapes.filter((s) => showAll || p.reviewIds.has(s.sourceId));
  return (
    <section className={styles.reviewCard}>
      <header>
        <h2>Review list</h2>
        <label className={styles.toggle}>
          <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Show all {total}{' '}
          shapes
        </label>
      </header>
      {rows.length === 0 && (
        <p className={shared.empty}>Nothing to review. Everything was mapped from stencils or matched to assets.</p>
      )}
      <ul className={styles.reviewList}>
        {rows.map((s) => {
          const d = p.decisions[s.sourceId];
          if (!d) return null;
          return (
            <ReviewItem
              key={s.sourceId}
              shape={s}
              decision={d}
              match={p.matches.get(s.sourceId)}
              open={p.reviewIds.has(s.sourceId) && !p.resolved.has(s.sourceId)}
              assetOptions={p.assets.filter(
                (a) => a.type === d.type && (!p.usedAssets.has(a.id) || a.id === d.assetId),
              )}
              onDecide={(patch) => p.onDecide(s.sourceId, patch)}
            />
          );
        })}
      </ul>
    </section>
  );
}
