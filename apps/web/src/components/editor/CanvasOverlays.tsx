import type { DiagramEngine } from '@adp/diagram-engine';

import { Icon } from '@/components/Icon';
import { Tooltip } from '@/components/ui';

import styles from './CanvasOverlays.module.css';

/** Things drawn on top of the canvas: empty-state hint, legends, zoom controls. */

export function EmptyCanvasHint() {
  return (
    <div className={styles.emptyHint}>
      <Icon name="grid" size={28} />
      <strong>Empty diagram</strong>
      <span>Drag shapes or assets from the left panel, or click one to add it.</span>
    </div>
  );
}

export function ChangeLegend() {
  return (
    <div className={styles.legend} aria-label="Legend">
      <span className={styles.lgAdded}>Added</span>
      <span className={styles.lgChanged}>Changed</span>
      <span className={styles.lgRemoved}>Removed</span>
    </div>
  );
}

/** `stacked`: sits above the change legend when both show. */
export function PrivacyLegend({ stacked }: { stacked: boolean }) {
  return (
    <div className={`${styles.legend} ${stacked ? styles.legendStacked : ''}`} aria-label="Data class legend">
      <span className={styles.lgPersonal}>Personal</span>
      <span className={styles.lgFinancial}>Financial</span>
      <span className={styles.lgHealth}>Health</span>
      <span className={styles.lgConfidential}>Confidential</span>
      <span className={styles.lgNone}>Unclassified</span>
    </div>
  );
}

export function ZoomControls({ zoom, engine }: { zoom: number; engine: DiagramEngine | null }) {
  return (
    <div className={styles.zoom}>
      <Tooltip content="Zoom out" side="top">
        <button className="ui-btn ui-btn--icon" aria-label="Zoom out" onClick={() => engine?.zoomBy(1 / 1.2)}>
          <Icon name="zoomOut" />
        </button>
      </Tooltip>
      <span className={styles.zoomValue}>{Math.round(zoom * 100)}%</span>
      <Tooltip content="Zoom in" side="top">
        <button className="ui-btn ui-btn--icon" aria-label="Zoom in" onClick={() => engine?.zoomBy(1.2)}>
          <Icon name="zoomIn" />
        </button>
      </Tooltip>
      <Tooltip content="Fit to screen" side="top">
        <button className="ui-btn ui-btn--icon" aria-label="Fit to screen" onClick={() => engine?.zoomToFit()}>
          <Icon name="fit" />
        </button>
      </Tooltip>
    </div>
  );
}
