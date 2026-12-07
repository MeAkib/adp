import type { Selection } from '@adp/diagram-engine';
import type { DiagramDoc } from '@adp/diagram-model';

export type ShapePatch = {
  type?: DiagramDoc['shapes'][number]['type'];
  label?: string;
  assetId?: string | null;
  /** `link` shapes: target diagram ('' = none). */
  linkId?: string;
};
export type ConnectorPatch = { label?: string; style?: 'solid' | 'dashed' };
export type OnSelect = (sel: Selection) => void;

export const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
