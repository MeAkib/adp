import { Icon } from '@/components/Icon';

import { FileDrop } from './FileDrop';
import styles from './import.module.css';

import type { ReactNode } from 'react';

/** First step of an import: what happens, the drop zone, a read error, and sample/template links. */
export function FileStep(p: {
  intro: ReactNode;
  accept: string;
  hint: string;
  busy: boolean;
  error: string | null;
  onFile: (file: File) => void;
  /** Links under the drop zone (sample file, template). */
  extras: ReactNode;
}) {
  return (
    <>
      <p className="ui-muted">{p.intro}</p>
      <FileDrop accept={p.accept} hint={p.hint} busy={p.busy} onFile={p.onFile} />
      {p.error && (
        <p className={styles.error} role="alert">
          <Icon name="alert" /> {p.error}
        </p>
      )}
      <p className={styles.sample}>{p.extras}</p>
    </>
  );
}

/** Link-styled button for the sample/template links. */
export function LinkButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button className={styles.link} onClick={onClick}>
      {children}
    </button>
  );
}

/** Fetch a file from /public/samples and hand it to the import as if the user picked it. */
export async function loadSampleFile(path: string, name: string): Promise<File> {
  const res = await fetch(path);
  return new File([await res.blob()], name);
}
