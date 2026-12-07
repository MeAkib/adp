import Link from 'next/link';

import { Icon } from '@/components/Icon';
import { StatusChip } from '@/components/StatusChip';
import type { DiagramRecord } from '@/lib/repo';

import styles from './EditorTopBar.module.css';
import { SaveStatus } from './SaveStatus';

import type { SaveState } from './hooks/useAutosave';
import type { ReactNode } from 'react';

/** Back link, name, status chip, save state — and the toolbar groups passed as children. */
export function EditorTopBar(p: { record: DiagramRecord; saveState: SaveState | null; children: ReactNode }) {
  return (
    <div className={styles.topbar}>
      <div className={styles.titleBlock}>
        <Link href="/diagrams" className={styles.crumb}>
          <Icon name="back" /> Diagrams
        </Link>
        <h1 className={styles.title}>{p.record.name}</h1>
        <StatusChip record={p.record} />
        {p.saveState && <SaveStatus state={p.saveState} />}
      </div>
      <div className={styles.toolbar} role="toolbar" aria-label="Diagram actions">
        {p.children}
      </div>
    </div>
  );
}

/** Thin divider between toolbar groups. */
export const ToolbarSeparator = () => <span className={styles.sep} />;
