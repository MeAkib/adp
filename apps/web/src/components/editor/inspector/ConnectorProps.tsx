import type { Asset, Connector, DiagramDoc } from '@adp/diagram-model';

import { CommitInput } from './CommitInput';
import styles from './inspector.module.css';

import type { ConnectorPatch } from './types';

export function ConnectorProps(p: {
  connector: Connector;
  doc: DiagramDoc;
  assets: Asset[];
  editable: boolean;
  onChange: (patch: ConnectorPatch) => void;
}) {
  const c = p.connector;
  const name = (id: string) => {
    const s = p.doc.shapes.find((x) => x.id === id);
    const a = s?.assetId ? p.assets.find((x) => x.id === s.assetId) : undefined;
    return a?.name ?? s?.label ?? id;
  };
  return (
    <div>
      <h3 className={styles.panelTitle}>Connection</h3>
      <p className={styles.connPath}>
        {name(c.sourceId)} <span aria-hidden="true">→</span> {name(c.targetId)}
      </p>
      <label className="ui-field">
        <span>Label</span>
        <CommitInput
          value={c.label}
          readOnly={!p.editable}
          placeholder="e.g. HTTPS, SQL"
          onCommit={(v) => p.onChange({ label: v })}
        />
      </label>
      <label className="ui-field">
        <span>Line</span>
        <select
          className="ui-select"
          value={c.style}
          disabled={!p.editable}
          onChange={(e) => p.onChange({ style: e.target.value as 'solid' | 'dashed' })}
        >
          <option value="solid">Solid</option>
          <option value="dashed">Dashed</option>
        </select>
      </label>
    </div>
  );
}
