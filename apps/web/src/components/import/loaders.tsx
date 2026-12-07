'use client';

import dynamic from 'next/dynamic';

/**
 * Import screens parse files and draw a preview with the diagram engine,
 * which needs the browser DOM — so they load on the client only.
 */
const loading = () => <div style={{ padding: 24, color: 'var(--color-text-muted)' }}>Loading…</div>;

export const DiagramImportLoader = dynamic(() => import('./diagram/DiagramImport').then((m) => m.DiagramImport), {
  ssr: false,
  loading,
});
export const AssetImportLoader = dynamic(() => import('./asset/AssetImport').then((m) => m.AssetImport), {
  ssr: false,
  loading,
});
