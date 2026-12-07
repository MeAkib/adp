import Link from 'next/link';

import shared from '@/components/import/import.module.css';

import styles from './asset-import.module.css';

import type { ImportResult } from './useAssetImport';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function ImportDone({ result, onAgain }: { result: ImportResult; onAgain: () => void }) {
  return (
    <section className={`${shared.card} ${styles.done}`}>
      <h2>Import finished</h2>
      <p>
        {plural(result.created, 'new asset')} created, {result.updated} updated
        {result.skipped ? `, ${plural(result.skipped, 'row')} with errors skipped` : ''}.
      </p>
      <div style={{ display: 'flex', gap: 8 }}>
        <Link href="/inventory" className="ui-btn ui-btn--primary">
          Open inventory
        </Link>
        <button className="ui-btn" onClick={onAgain}>
          Import another file
        </button>
      </div>
    </section>
  );
}
