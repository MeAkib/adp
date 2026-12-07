import { Icon } from '@/components/Icon';
import { Menu, MenuItem } from '@/components/ui';

export type ExportKind = 'png' | 'svg' | 'json';

/** Privacy view, compare against live, export. */
export function ViewTools(p: {
  privacy: boolean;
  onTogglePrivacy: () => void;
  /** null = compare is not offered in this mode. */
  compare: boolean | null;
  canCompare: boolean;
  onToggleCompare: () => void;
  onExport: (kind: ExportKind) => void;
}) {
  return (
    <>
      <button
        className={`ui-btn ${p.privacy ? 'ui-btn--on' : ''}`}
        aria-pressed={p.privacy}
        onClick={p.onTogglePrivacy}
        title="Colour shapes by data class"
      >
        <Icon name="shield" /> Privacy
      </button>
      {p.compare !== null && (
        <button
          className={`ui-btn ${p.compare ? 'ui-btn--on' : ''}`}
          aria-pressed={p.compare}
          onClick={p.onToggleCompare}
          disabled={!p.canCompare}
          title={p.canCompare ? 'Show changes against live' : 'Nothing is live yet'}
        >
          <Icon name="compare" /> Compare
        </button>
      )}
      <Menu
        label={
          <>
            <Icon name="download" /> Export
          </>
        }
      >
        <MenuItem onSelect={() => p.onExport('png')}>PNG image</MenuItem>
        <MenuItem onSelect={() => p.onExport('svg')}>SVG (vector)</MenuItem>
        <MenuItem onSelect={() => p.onExport('json')}>JSON (diagram data)</MenuItem>
      </Menu>
    </>
  );
}
