'use client';

import { useMemo, useState } from 'react';

import { ICONS } from '@adp/diagram-engine';
import { DATA_CLASS_LABEL, SHAPE_CATALOG, primaryDataClass, type Asset, type ShapeType } from '@adp/diagram-model';

import { Icon, ShapeIcon } from '@/components/Icon';
import { Tab, TabList, TabPanel, Tabs } from '@/components/ui';

import { DND_MIME, type DragPayload } from './Canvas';
import styles from './Palette.module.css';

interface Props {
  disabled: boolean;
  assets: Asset[];
  /** Asset ids already on the canvas. */
  usedAssetIds: Set<string>;
  /** Keyboard / click alternative to drag and drop. */
  onAdd: (type: ShapeType, assetId?: string) => void;
}

const GROUPS = ['Network', 'Compute', 'Data', 'Other'] as const;

function dragProps(payload: DragPayload, disabled: boolean) {
  return {
    draggable: !disabled,
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.setData(DND_MIME, JSON.stringify(payload));
      e.dataTransfer.effectAllowed = 'copy';
    },
  };
}

export function Palette({ disabled, assets, usedAssetIds, onAdd }: Props) {
  const [tab, setTab] = useState<'shapes' | 'assets'>('shapes');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    // assets from other locations (restricted cards) cannot be placed
    return assets.filter(
      (a) =>
        !a.restricted && (!q || a.id.toLowerCase().includes(q) || a.name.toLowerCase().includes(q) || a.type.includes(q)),
    );
  }, [assets, query]);

  return (
    <aside className={styles.palette} aria-label="Shapes and assets">
      <Tabs value={tab} onValueChange={setTab}>
        <TabList label="Palette">
          <Tab value="shapes">Shapes</Tab>
          <Tab value="assets">Assets</Tab>
        </TabList>

        {disabled && <p className={styles.paletteNote}>Read-only. Start editing to add shapes.</p>}

        <TabPanel value="shapes" className={styles.paletteBody}>
          {GROUPS.map((g) => (
            <section key={g}>
              <h3 className={styles.groupTitle}>{g}</h3>
              <div className={styles.shapeGrid}>
                {SHAPE_CATALOG.filter((s) => s.group === g).map((s) => (
                  <button
                    key={s.type}
                    className={styles.shapeItem}
                    disabled={disabled}
                    title={`Drag to the canvas, or click to add “${s.label}”`}
                    onClick={() => onAdd(s.type)}
                    {...dragProps({ type: s.type }, disabled)}
                  >
                    <ShapeIcon d={ICONS[s.type]} />
                    <span>{s.label}</span>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </TabPanel>
        <TabPanel value="assets" className={styles.paletteBody}>
          <label className={styles.paletteSearch}>
            <Icon name="search" />
            <input
              placeholder="Search assets"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search assets"
            />
          </label>
          <ul className={styles.assetList}>
            {filtered.map((a) => {
              const used = usedAssetIds.has(a.id);
              const dc = primaryDataClass(a.dataClasses);
              return (
                <li key={a.id}>
                  <button
                    className={styles.assetItem}
                    disabled={disabled || used}
                    title={used ? 'Already on this diagram' : 'Drag to the canvas, or click to add'}
                    onClick={() => onAdd(a.type, a.id)}
                    {...dragProps({ type: a.type, assetId: a.id }, disabled || used)}
                  >
                    <ShapeIcon d={ICONS[a.type]} size={18} />
                    <span className={styles.assetText}>
                      <strong>{a.name}</strong>
                      <span className="ui-mono">{a.id}</span>
                    </span>
                    {used ? (
                      <span className="ui-chip">On diagram</span>
                    ) : dc ? (
                      <span className={`ui-chip ui-chip--${dc}`}>{DATA_CLASS_LABEL[dc]}</span>
                    ) : null}
                  </button>
                </li>
              );
            })}
            {filtered.length === 0 && <li className={styles.paletteNote}>No assets match.</li>}
          </ul>
        </TabPanel>
      </Tabs>
    </aside>
  );
}
