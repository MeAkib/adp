'use client';

import { useEffect, useMemo, useState } from 'react';

import {
  ImportError,
  applyAssetImport,
  autoMapColumns,
  checkAssetRows,
  missingFields,
  type ColumnMapping,
  type Sheet,
  type TargetField,
} from '@adp/diagram-import';
import type { Asset } from '@adp/diagram-model';

import { errorMessage, repo } from '@/lib/repo';

import { readSheetFile } from './readSheetFile';

export interface ImportResult {
  created: number;
  updated: number;
  skipped: number;
}

/**
 * State and steps of the asset import: read file → map columns → check rows → import.
 * The check is recomputed whenever the mapping changes.
 */
export function useAssetImport() {
  const [inventory, setInventory] = useState<Asset[]>([]);
  const [fileName, setFileName] = useState('');
  const [sheets, setSheets] = useState<Sheet[] | null>(null);
  const [sheetIndex, setSheetIndex] = useState(0);
  const [mapping, setMapping] = useState<ColumnMapping[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<ImportResult | null>(null);

  useEffect(() => {
    repo
      .assets()
      .then(setInventory)
      .catch((e) => setError(errorMessage(e)));
  }, []);

  const sheet = sheets?.[sheetIndex] ?? null;
  const header = sheet?.rows[0] ?? [];
  const dataRows = useMemo(() => sheet?.rows.slice(1).filter((r) => r.some((c) => c.trim())) ?? [], [sheet]);

  useEffect(() => {
    if (sheet) setMapping(autoMapColumns(sheet.rows[0] ?? [], sheet.rows[1] ?? []));
  }, [sheet]);

  const missing = missingFields(mapping);
  const check = useMemo(
    () => (sheet && !missing.length ? checkAssetRows(dataRows, mapping, inventory) : null),
    [sheet, dataRows, mapping, inventory, missing.length],
  );

  async function readFile(file: File) {
    setBusy(true);
    setError(null);
    try {
      const all = await readSheetFile(file);
      const first = all.findIndex((s) => s.rows.length > 1);
      if (first < 0) throw new ImportError('The file has no data rows. Row 1 must hold the column names.');
      setFileName(file.name);
      setSheets(all);
      setSheetIndex(first);
    } catch (e) {
      setError(e instanceof ImportError ? e.message : 'Could not read this file.');
    } finally {
      setBusy(false);
    }
  }

  /** Map a column to a field. A required field maps to one column only: the other column is freed. */
  function setTarget(index: number, target: TargetField) {
    setMapping((m) =>
      m.map((c) => {
        if (c.index !== index && c.target === target && target !== 'attr' && target !== 'skip')
          return { ...c, target: 'skip', status: 'skip' };
        if (c.index === index) return { ...c, target, status: target === 'skip' ? 'skip' : 'matched' };
        return c;
      }),
    );
  }

  function setAttrKey(index: number, key: string) {
    setMapping((all) => all.map((c) => (c.index === index ? { ...c, attrKey: key.trim() || c.attrKey } : c)));
  }

  async function runImport() {
    if (!check || !repo.saveAssets) return;
    await repo.saveAssets(applyAssetImport(inventory, check));
    setDone({ created: check.counts.new, updated: check.counts.update, skipped: check.counts.error });
    setInventory(await repo.assets());
  }

  /** Back to step 1. */
  function chooseAnotherFile() {
    setDone(null);
    setSheets(null);
  }

  return {
    fileName,
    sheets,
    sheet,
    sheetIndex,
    setSheetIndex,
    header,
    dataRows,
    mapping,
    missing,
    check,
    busy,
    error,
    done,
    readFile,
    setTarget,
    setAttrKey,
    runImport,
    chooseAnotherFile,
  };
}
