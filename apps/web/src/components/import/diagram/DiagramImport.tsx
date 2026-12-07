'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';

import { Icon } from '@/components/Icon';
import { FileStep, LinkButton, loadSampleFile } from '@/components/import/FileStep';
import shared from '@/components/import/import.module.css';
import { ImportBlocked, ImportPage } from '@/components/import/ImportPage';
import { useCurrentUser } from '@/lib/session';
import { canEdit } from '@/lib/users';

import styles from './diagram-import.module.css';
import { ImportFileCard } from './ImportFileCard';
import { ImportStats } from './ImportStats';
import { ReviewList } from './ReviewList';
import { useDiagramImport } from './useDiagramImport';

const DiagramPreview = dynamic(() => import('./DiagramPreview'), {
  ssr: false,
  loading: () => <div className={styles.preview} />,
});

const TITLE = 'Import diagram';
const BACK = { href: '/diagrams', label: 'Diagrams' };

/** diagrams.net / Visio → draft diagram: upload, then review guesses next to a live preview. State in useDiagramImport. */
export function DiagramImport() {
  const user = useCurrentUser();
  const s = useDiagramImport();

  if (!canEdit(user)) {
    return (
      <ImportBlocked title={TITLE} message="Only editors can import diagrams. Switch user in the header to try it." />
    );
  }

  // step 1: file
  if (!s.loaded || !s.page) {
    return (
      <ImportPage title={TITLE} back={BACK}>
        <FileStep
          intro="We redraw the file in the platform style and link shapes to asset records. Nothing is saved until you choose “Save as draft diagram”."
          accept=".drawio,.xml,.dio,.vsdx,.vsd"
          hint="diagrams.net (.drawio, .xml) or Visio (.vsdx)"
          busy={s.busy}
          error={s.error}
          onFile={(f) => void s.readFile(f)}
          extras={
            <>
              No file at hand?{' '}
              <LinkButton
                onClick={async () =>
                  s.readFile(await loadSampleFile('/samples/network-apac.drawio', 'network-apac.drawio'))
                }
              >
                Try the sample network diagram
              </LinkButton>
            </>
          }
        />
      </ImportPage>
    );
  }

  // step 2: review
  const { page, built, openCount: open } = s;
  return (
    <ImportPage title={TITLE} back={BACK} wide>
      <ImportFileCard
        fileName={s.loaded.fileName}
        diagram={s.loaded.diagram}
        details={s.details}
        onDetails={s.setDetails}
        locations={s.locations}
        pageIndex={s.pageIndex}
        onPage={s.setPageIndex}
        onChooseAnother={s.chooseAnotherFile}
      />

      <ImportStats
        total={page.shapes.length}
        reviewCount={s.reviewIds.size}
        openCount={open}
        connectors={built?.connectorCount ?? 0}
        skippedConnectors={built?.skippedConnectors ?? 0}
        linked={s.usedAssets.size}
      />

      {page.warnings.length > 0 && (
        <ul className={styles.warnings}>
          {page.warnings.map((w) => (
            <li key={w}>
              <Icon name="alert" size={14} /> {w}
            </li>
          ))}
        </ul>
      )}

      <div className={styles.split}>
        <section className={styles.previewCard}>
          <header>
            <h2>Preview</h2>
            <span className="ui-muted">Amber = waiting for your review</span>
          </header>
          {built && <DiagramPreview doc={built.doc} assets={s.assets} marks={s.marks} />}
        </section>
        <ReviewList
          page={page}
          decisions={s.decisions}
          matches={s.matches}
          reviewIds={s.reviewIds}
          resolved={s.resolved}
          assets={s.assets}
          usedAssets={s.usedAssets}
          onDecide={s.decide}
        />
      </div>

      <footer className={shared.footer}>
        <p className="ui-muted">
          {open
            ? `${open} item${open > 1 ? 's' : ''} not reviewed yet — they import with the guessed type. `
            : 'All items reviewed. '}
          The diagram is saved as a draft and goes live only after approval.
        </p>
        <Link href="/diagrams" className="ui-btn">
          Cancel import
        </Link>
        {s.saveError && (
          <p className={shared.footerError} role="alert">
            {s.saveError}
          </p>
        )}
        <button
          className="ui-btn ui-btn--primary"
          disabled={!built?.shapeCount || !s.details.name.trim() || s.saving}
          onClick={() => void s.save()}
        >
          {s.saving ? 'Saving…' : `Save as draft diagram (${built?.shapeCount ?? 0} shapes)`}
        </button>
      </footer>
    </ImportPage>
  );
}
