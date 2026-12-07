'use client';

import { useEffect, useState } from 'react';

import type { RestoreCheck } from '@adp/diagram-model';

import { Dialog, DialogClose, DialogFooter } from '@/components/ui';
import { errorMessage, repo } from '@/lib/repo';

import styles from './Dialogs.module.css';

/**
 * Restore = copy an old version into a draft; it goes live only after review (rollback moves forward).
 * Before that, say plainly what it will NOT bring back: asset values changed by later approvals,
 * and assets or linked diagrams that no longer exist.
 */
export function RestoreDialog(p: {
  diagramId: string;
  version: number | null;
  onOpenChange: (open: boolean) => void;
  onRestore: (version: number) => void;
}) {
  const [check, setCheck] = useState<RestoreCheck | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setCheck(null);
    setError(null);
    if (p.version !== null) repo.restoreCheck(p.diagramId, p.version).then(setCheck, (e) => setError(errorMessage(e)));
  }, [p.diagramId, p.version]);

  const v = p.version;
  return (
    <Dialog
      open={v !== null}
      onOpenChange={p.onOpenChange}
      title={`Restore v${v ?? ''} as a draft?`}
      description="The live diagram does not change now. You review the draft, submit it, and it goes live after approval as a new version."
    >
      {error && <p className={styles.dialogErrors}>{error}</p>}
      {!check && !error && <p className="ui-muted">Checking what can be restored…</p>}
      {check && (
        <div className={styles.restoreNotes}>
          {check.laterAssetEdits.length > 0 && (
            <>
              <strong>Asset values are not rolled back</strong>
              <p>Later approvals changed these inventory values. Restoring the diagram keeps today’s values:</p>
              <ul>
                {check.laterAssetEdits.map((e) => (
                  <li key={`${e.version}-${e.assetId}`}>
                    <span className="ui-mono">{e.assetId}</span> (v{e.version}):{' '}
                    {Object.entries(e.attrs)
                      .map(([k, val]) => `${k} → ${val}`)
                      .join(', ')}
                  </li>
                ))}
              </ul>
            </>
          )}
          {(check.missingAssets.length > 0 || check.missingLinks.length > 0) && (
            <>
              <strong>Some items no longer exist</strong>
              <p>
                {check.missingAssets.length > 0 && <>Assets: {check.missingAssets.join(', ')}. </>}
                {check.missingLinks.length > 0 && <>{check.missingLinks.length} linked diagram(s). </>}
                Fix or remove them in the draft before you submit.
              </p>
            </>
          )}
          {!check.laterAssetEdits.length && !check.missingAssets.length && !check.missingLinks.length && (
            <p>Everything in v{check.version} can be restored.</p>
          )}
        </div>
      )}
      <DialogFooter>
        <DialogClose>Cancel</DialogClose>
        <button
          className="ui-btn ui-btn--primary"
          disabled={!check}
          onClick={() => {
            if (v !== null) p.onRestore(v);
            p.onOpenChange(false);
          }}
        >
          Restore as draft
        </button>
      </DialogFooter>
    </Dialog>
  );
}
