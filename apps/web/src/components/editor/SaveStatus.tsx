import { Icon } from '@/components/Icon';

import styles from './EditorTopBar.module.css';

import type { SaveState } from './hooks/useAutosave';

/** Autosave state next to the title: Saving… / Draft saved · 14:05 / Not saved. */
export function SaveStatus({ state }: { state: SaveState }) {
  switch (state.status) {
    case 'saving':
      return (
        <span className={styles.saved} role="status">
          Saving…
        </span>
      );
    case 'saved':
      return (
        <span className={styles.saved} role="status">
          <Icon name="check" size={14} /> Draft saved ·{' '}
          {new Date(state.at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
        </span>
      );
    case 'error':
      return (
        <span className={`${styles.saved} ${styles.saveError}`} role="alert">
          <Icon name="alert" size={14} /> {state.retry ? 'Not saved yet — will retry' : 'Not saved'}
        </span>
      );
    default:
      return null;
  }
}
