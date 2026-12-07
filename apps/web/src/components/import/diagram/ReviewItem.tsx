import { ICONS } from '@adp/diagram-engine';
import type { AssetMatch, ImportedShape, ShapeDecision } from '@adp/diagram-import';
import { SHAPE_CATALOG, isContainerType, type Asset, type ShapeType } from '@adp/diagram-model';

import { Icon, ShapeIcon } from '@/components/Icon';

import styles from './diagram-import.module.css';

const MATCH_LABEL: Record<AssetMatch['by'], string> = {
  'shape-data': 'Matched by shape data',
  'id-in-label': 'Matched by ID in label',
  name: 'Matched by name — check',
};

/** One imported shape: import or skip, its type, and its asset. "Looks right" confirms a guess. */
export function ReviewItem(p: {
  shape: ImportedShape;
  decision: ShapeDecision;
  match: AssetMatch | undefined;
  /** Still waiting for review (shown in amber). */
  open: boolean;
  /** Assets the user can pick: same type, not used by another shape. */
  assetOptions: Asset[];
  onDecide: (patch: Partial<ShapeDecision>) => void;
}) {
  const { shape: s, decision: d, match } = p;
  const typeOptions = SHAPE_CATALOG.filter((c) => isContainerType(c.type) === (s.kind === 'container'));
  return (
    <li
      className={`${styles.reviewItem} ${p.open ? styles.reviewOpen : ''} ${d.action === 'skip' ? styles.reviewSkipped : ''}`}
    >
      <div className={styles.reviewHead}>
        <span className={styles.reviewIcon}>
          <ShapeIcon d={ICONS[d.type]} size={18} />
        </span>
        <div className={styles.reviewText}>
          <strong>{s.label || <span className="ui-muted">(no text)</span>}</strong>
          <span className="ui-muted">{s.description}</span>
        </div>
        <div className={styles.segment} role="group" aria-label="Action">
          <button aria-pressed={d.action === 'import'} onClick={() => p.onDecide({ action: 'import' })}>
            Import
          </button>
          <button aria-pressed={d.action === 'skip'} onClick={() => p.onDecide({ action: 'skip' })}>
            Skip
          </button>
        </div>
      </div>
      {d.action === 'import' && (
        <div className={styles.reviewFields}>
          <label>
            <span>Type{s.typeSource !== 'stencil' && !match ? ' (guessed)' : ''}</span>
            <select
              className="ui-select"
              value={d.type}
              onChange={(e) => p.onDecide({ type: e.target.value as ShapeType, assetId: null })}
            >
              {typeOptions.map((c) => (
                <option key={c.type} value={c.type}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          {d.type !== 'zone' && d.type !== 'user' && d.type !== 'cloud' && (
            <label>
              <span>Asset {match && d.assetId === match.assetId ? `· ${MATCH_LABEL[match.by]}` : ''}</span>
              <select
                className="ui-select"
                value={d.assetId ?? ''}
                onChange={(e) => p.onDecide({ assetId: e.target.value || null })}
              >
                <option value="">Not linked</option>
                {p.assetOptions.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.id} · {a.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}
      {p.open && (
        <button className={styles.confirm} onClick={() => p.onDecide({})}>
          <Icon name="check" size={14} /> Looks right
        </button>
      )}
    </li>
  );
}
