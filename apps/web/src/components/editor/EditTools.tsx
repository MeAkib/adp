import { Icon } from '@/components/Icon';
import { Tooltip } from '@/components/ui';

import { ToolbarSeparator } from './EditorTopBar';

/** Undo, redo, delete — shown only while editing. */
export function EditTools(p: {
  canUndo: boolean;
  canRedo: boolean;
  hasSelection: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onDelete: () => void;
}) {
  return (
    <>
      <Tooltip content="Undo (Ctrl+Z)">
        <button className="ui-btn ui-btn--icon" aria-label="Undo" disabled={!p.canUndo} onClick={p.onUndo}>
          <Icon name="undo" />
        </button>
      </Tooltip>
      <Tooltip content="Redo (Ctrl+Shift+Z)">
        <button className="ui-btn ui-btn--icon" aria-label="Redo" disabled={!p.canRedo} onClick={p.onRedo}>
          <Icon name="redo" />
        </button>
      </Tooltip>
      <Tooltip content="Delete (Del)">
        <button
          className="ui-btn ui-btn--icon"
          aria-label="Delete selected"
          disabled={!p.hasSelection}
          onClick={p.onDelete}
        >
          <Icon name="trash" />
        </button>
      </Tooltip>
      <ToolbarSeparator />
    </>
  );
}
