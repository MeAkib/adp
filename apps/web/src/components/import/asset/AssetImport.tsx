'use client';

import Link from 'next/link';

import { FIELD_LABEL, assetTemplateCsv } from '@adp/diagram-import';

import { Icon } from '@/components/Icon';
import { FileStep, LinkButton, loadSampleFile } from '@/components/import/FileStep';
import shared from '@/components/import/import.module.css';
import { ImportBlocked, ImportPage } from '@/components/import/ImportPage';
import { downloadBlob } from '@/lib/browser';
import { repo } from '@/lib/repo';
import { useCurrentUser } from '@/lib/session';
import { canEdit } from '@/lib/users';

import styles from './asset-import.module.css';
import { ColumnMapping } from './ColumnMapping';
import { DataCheck } from './DataCheck';
import { ImportDone } from './ImportDone';
import { ImportSteps } from './ImportSteps';
import { RowsTable } from './RowsTable';
import { useAssetImport } from './useAssetImport';

const TITLE = 'Import assets';
const BACK = { href: '/inventory', label: 'Inventory' };

/** Excel/CSV → inventory, in three steps: upload, map + check, import. State lives in useAssetImport. */
export function AssetImport() {
  const user = useCurrentUser();
  const s = useAssetImport();

  if (!repo.saveAssets) {
    return (
      <ImportBlocked
        title={TITLE}
        message="Asset import is not connected to the server yet. It works in the browser-only demo (no NEXT_PUBLIC_API_URL)."
      >
        <Link href="/inventory" className="ui-btn">
          Back to inventory
        </Link>
      </ImportBlocked>
    );
  }
  if (!canEdit(user)) {
    return (
      <ImportBlocked
        title={TITLE}
        message="Only editors and admins can import assets. Switch user in the header to try it."
      />
    );
  }

  // step 3: done
  if (s.done) {
    return (
      <ImportPage title={TITLE}>
        <ImportSteps step={3} />
        <ImportDone result={s.done} onAgain={s.chooseAnotherFile} />
      </ImportPage>
    );
  }

  // step 1: file
  if (!s.sheet || !s.sheets) {
    return (
      <ImportPage title={TITLE} back={BACK}>
        <ImportSteps step={1} />
        <FileStep
          intro={
            <>
              Row 1 must hold column names. Rows are matched to the inventory by <strong>Asset ID</strong>: existing
              assets are updated, new IDs are created. Empty cells never clear existing values.
            </>
          }
          accept=".xlsx,.csv,.xls"
          hint="Excel (.xlsx) or CSV"
          busy={s.busy}
          error={s.error}
          onFile={(f) => void s.readFile(f)}
          extras={
            <>
              <LinkButton
                onClick={() =>
                  downloadBlob(new Blob([assetTemplateCsv()], { type: 'text/csv' }), 'asset-import-template.csv')
                }
              >
                Download template (CSV)
              </LinkButton>{' '}
              ·{' '}
              <LinkButton
                onClick={async () => s.readFile(await loadSampleFile('/samples/assets-apac.xlsx', 'assets-apac.xlsx'))}
              >
                Try the sample Excel file
              </LinkButton>
            </>
          }
        />
      </ImportPage>
    );
  }

  // step 2: map and check
  const { check, missing } = s;
  const importable = check ? check.counts.new + check.counts.update : 0;

  return (
    <ImportPage title={TITLE} back={BACK} wide>
      <ImportSteps step={2} />
      <ColumnMapping
        fileName={s.fileName}
        sheets={s.sheets}
        sheetIndex={s.sheetIndex}
        onSheet={s.setSheetIndex}
        header={s.header}
        rowCount={s.dataRows.length}
        mapping={s.mapping}
        onTarget={s.setTarget}
        onAttrKey={s.setAttrKey}
      />

      {missing.length > 0 && (
        <p className={styles.missing} role="alert">
          <Icon name="alert" size={14} /> Map a column to:{' '}
          {missing.map((f) => FIELD_LABEL[f].replace(' (required)', '')).join(', ')}.
        </p>
      )}

      {check && <DataCheck check={check} />}
      {check && <RowsTable check={check} />}

      <p className={styles.note}>
        Front-end build: the import is saved in this browser right away. With the API, an import into an inventory that
        already has data becomes a pending change for an approver.
      </p>

      <footer className={shared.footer}>
        <p className="ui-muted">
          {check?.counts.error ? `${check.counts.error} rows with errors will be skipped.` : 'Error rows are skipped.'}
        </p>
        <button className="ui-btn" onClick={s.chooseAnotherFile}>
          Back
        </button>
        <button className="ui-btn ui-btn--primary" disabled={!importable} onClick={() => void s.runImport()}>
          Import {importable} valid row{importable === 1 ? '' : 's'}
        </button>
      </footer>
    </ImportPage>
  );
}
