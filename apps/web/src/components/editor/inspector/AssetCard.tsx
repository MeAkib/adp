import { DATA_CLASS_LABEL, type Asset } from '@adp/diagram-model';

import { Icon } from '@/components/Icon';
import { Tooltip } from '@/components/ui';

import { CommitInput } from './CommitInput';
import styles from './inspector.module.css';

/** The asset a shape links to. Attribute edits go into the draft (`edits`), not straight to the inventory. */
export function AssetCard(p: {
  asset: Asset;
  edits: Record<string, string>;
  editable: boolean;
  onUnlink: () => void;
  onAttr: (key: string, value: string) => void;
}) {
  const { asset, edits } = p;
  if (asset.restricted) {
    return (
      <div className={styles.assetCard}>
        <div className={styles.assetCardHead}>
          <span className="ui-mono">{asset.id}</span>
        </div>
        <p className="ui-muted">
          <Icon name="lock" size={14} /> {asset.location} — outside your locations. Its details are hidden and cannot be
          changed here.
        </p>
      </div>
    );
  }
  return (
    <div className={styles.assetCard}>
      <div className={styles.assetCardHead}>
        <span className="ui-mono">{asset.id}</span>
        {p.editable && (
          <Tooltip content="Unlink asset" side="left">
            <button className="ui-btn ui-btn--ghost ui-btn--icon" aria-label="Unlink asset" onClick={p.onUnlink}>
              <Icon name="unlink" />
            </button>
          </Tooltip>
        )}
      </div>
      <dl className={styles.facts}>
        <dt>Location</dt>
        <dd>{asset.location}</dd>
        <dt>Data classes</dt>
        <dd className={styles.chips}>
          {asset.dataClasses.length
            ? asset.dataClasses.map((d) => (
                <span key={d} className={`ui-chip ui-chip--${d}`}>
                  {DATA_CLASS_LABEL[d]}
                </span>
              ))
            : 'Unclassified'}
        </dd>
      </dl>
      <h4 className={styles.subTitle}>
        Attributes {p.editable && <span className="ui-muted">(changes go into this draft)</span>}
      </h4>
      {Object.entries(asset.attrs).map(([k, v]) => {
        const value = edits[k] ?? v;
        const changed = edits[k] !== undefined && edits[k] !== v;
        return (
          <label key={k} className="ui-field">
            <span>
              {k} {changed && <span className={styles.changedTag}>was {v}</span>}
            </span>
            <CommitInput value={value} readOnly={!p.editable} onCommit={(next) => p.onAttr(k, next)} />
          </label>
        );
      })}
    </div>
  );
}
