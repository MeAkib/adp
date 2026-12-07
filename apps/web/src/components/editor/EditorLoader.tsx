'use client';

import dynamic from 'next/dynamic';

/**
 * The diagram engine needs the browser DOM (SVG measuring, events),
 * so the editor is loaded on the client only.
 */
const Editor = dynamic(() => import('./Editor').then((m) => m.Editor), {
  ssr: false,
  loading: () => <div style={{ padding: 24, color: 'var(--color-text-muted)' }}>Loading editor…</div>,
});

export function EditorLoader({ id }: { id: string }) {
  return <Editor id={id} />;
}
