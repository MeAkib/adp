import { ICONS } from '@adp/diagram-engine';
import {
  SHAPE_CATALOG,
  isContainerType,
  shapeInfo,
  type Asset,
  type AssetEdits,
  type DiagramDoc,
  type Shape,
} from '@adp/diagram-model';

import { useLinkTargets } from '@/components/editor/hooks/useLinkRefs';
import { ShapeIcon } from '@/components/Icon';

import { AssetCard } from './AssetCard';
import { AssetLinker } from './AssetLinker';
import { CommitInput } from './CommitInput';
import styles from './inspector.module.css';
import { LinkTarget } from './LinkTarget';

import type { ShapePatch } from './types';

/** Selected shape: type, label, and its linked asset (or a way to link one). */
export function ShapeProps(p: {
  /** The diagram (a link shape cannot point to itself). */
  diagramId: string;
  shape: Shape;
  doc: DiagramDoc;
  assets: Asset[];
  assetEdits: AssetEdits;
  editable: boolean;
  onChange: (patch: ShapePatch) => void;
  onAssetAttr: (assetId: string, key: string, value: string) => void;
}) {
  const { shape } = p;
  const asset = shape.assetId ? p.assets.find((a) => a.id === shape.assetId) : undefined;
  const container = isContainerType(shape.type);
  const isLink = shape.type === 'link';
  const links = useLinkTargets();
  const target = isLink && shape.linkId ? links.refs.get(shape.linkId) : undefined;

  return (
    <div>
      <div className={styles.shapeHead}>
        <span className={styles.shapeHeadIcon}>
          <ShapeIcon d={ICONS[shape.type]} />
        </span>
        <div>
          <strong>{asset?.name ?? (shape.label || target?.name || shapeInfo(shape.type).label)}</strong>
          <div className="ui-muted">{shapeInfo(shape.type).label}</div>
        </div>
      </div>

      {!container && (
        <label className="ui-field">
          <span>Shape type</span>
          <select
            className="ui-select"
            value={shape.type}
            disabled={!p.editable || !!asset || isLink}
            onChange={(e) => p.onChange({ type: e.target.value as Shape['type'] })}
          >
            {SHAPE_CATALOG.filter((s) => !isContainerType(s.type) && (isLink || s.type !== 'link')).map((s) => (
              <option key={s.type} value={s.type}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      )}

      {!asset && (
        <label className="ui-field">
          <span>Label</span>
          <CommitInput value={shape.label} readOnly={!p.editable} onCommit={(v) => p.onChange({ label: v })} />
        </label>
      )}

      {isLink ? (
        <>
          <h3 className={styles.panelTitle}>Linked diagram</h3>
          <LinkTarget
            selfId={p.diagramId}
            linkId={shape.linkId}
            editable={p.editable}
            onChange={(linkId) => p.onChange({ linkId })}
          />
        </>
      ) : (
        <h3 className={styles.panelTitle}>Linked asset</h3>
      )}
      {isLink ? null : asset ? (
        <AssetCard
          asset={asset}
          edits={p.assetEdits[asset.id] ?? {}}
          editable={p.editable && !asset.restricted}
          onUnlink={() => p.onChange({ assetId: null, label: asset.name })}
          onAttr={(key, value) => p.onAssetAttr(asset.id, key, value)}
        />
      ) : container && shape.type === 'zone' ? (
        <p className={styles.hint}>Zones are drawing groups. They do not link to an asset.</p>
      ) : (
        <AssetLinker
          shape={shape}
          doc={p.doc}
          assets={p.assets}
          editable={p.editable}
          onLink={(assetId) => p.onChange({ assetId })}
        />
      )}
    </div>
  );
}
