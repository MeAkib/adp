'use client';

import type { Selection } from '@adp/diagram-engine';
import type { Asset, AssetEdits, DiagramDoc, DiffResult } from '@adp/diagram-model';

import { Tab, TabList, TabPanel, Tabs } from '@/components/ui';
import type { DiagramRecord } from '@/lib/repo';

import { ChangesPanel } from './ChangesPanel';
import { HistoryPanel } from './HistoryPanel';
import styles from './inspector.module.css';
import { PropertiesPanel } from './PropertiesPanel';

import type { ConnectorPatch, OnSelect, ShapePatch } from './types';

export type InspectorTab = 'properties' | 'changes' | 'history';

interface Props {
  tab: InspectorTab;
  onTab: (t: InspectorTab) => void;
  record: DiagramRecord;
  /** What the canvas currently shows. */
  doc: DiagramDoc;
  editable: boolean;
  selection: Selection;
  assets: Asset[];
  assetEdits: AssetEdits;
  diff: DiffResult | null;
  versionView: number | null;
  onShapeChange: (id: string, patch: ShapePatch) => void;
  onConnectorChange: (id: string, patch: ConnectorPatch) => void;
  onAssetAttr: (assetId: string, key: string, value: string) => void;
  onSelect: OnSelect;
  onViewVersion: (v: number | null) => void;
}

/** Right-hand panel: properties of the selection, the change list, version history. */
export function Inspector(p: Props) {
  const changeCount = p.diff?.changes.length ?? 0;
  return (
    <aside className={styles.inspector} aria-label="Inspector">
      <Tabs value={p.tab} onValueChange={p.onTab}>
        <TabList label="Inspector">
          <Tab value="properties">Properties</Tab>
          <Tab value="changes">Changes{changeCount ? <span className={styles.count}>{changeCount}</span> : null}</Tab>
          <Tab value="history">History</Tab>
        </TabList>
        <TabPanel value="properties" className={styles.inspectorBody}>
          <PropertiesPanel
            record={p.record}
            doc={p.doc}
            selection={p.selection}
            editable={p.editable}
            assets={p.assets}
            assetEdits={p.assetEdits}
            onShapeChange={p.onShapeChange}
            onConnectorChange={p.onConnectorChange}
            onAssetAttr={p.onAssetAttr}
            onSelect={p.onSelect}
          />
        </TabPanel>
        <TabPanel value="changes" className={styles.inspectorBody}>
          <ChangesPanel record={p.record} doc={p.doc} diff={p.diff} onSelect={p.onSelect} />
        </TabPanel>
        <TabPanel value="history" className={styles.inspectorBody}>
          <HistoryPanel record={p.record} versionView={p.versionView} onViewVersion={p.onViewVersion} />
        </TabPanel>
      </Tabs>
    </aside>
  );
}
