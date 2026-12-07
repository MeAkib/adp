import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import { MAX_SHAPES, validateDoc, type DiagramDoc, type DiagramRef } from '@adp/diagram-model';

import { Icon } from '@/components/Icon';
import { useLocations } from '@/components/locations/useLocations';
import { liveVersion, repo, type DiagramRecord } from '@/lib/repo';
import { userName } from '@/lib/users';

import styles from './inspector.module.css';

import type { OnSelect } from './types';

/** Diagram facts and checks (shown when nothing is selected). A check selects its shape when clicked. */
export function DiagramProps(p: { record: DiagramRecord; doc: DiagramDoc; onSelect: OnSelect }) {
  const issues = useMemo(() => validateDoc(p.doc), [p.doc]);
  const linked = p.doc.shapes.filter((s) => s.assetId).length;
  const live = liveVersion(p.record);
  const { label } = useLocations();
  const [incoming, setIncoming] = useState<DiagramRef[]>([]);
  useEffect(() => {
    repo.links(p.record.id).then((l) => setIncoming(l.incoming), () => setIncoming([]));
  }, [p.record.id, p.record.liveVersion]);
  return (
    <div>
      <h3 className={styles.panelTitle}>Diagram</h3>
      <dl className={styles.facts}>
        <dt>Name</dt>
        <dd>{p.record.name}</dd>
        <dt>Folder</dt>
        <dd>{p.record.folder}</dd>
        <dt>Location</dt>
        <dd>{label(p.record.locationPath) || p.record.location}</dd>
        <dt>Owner</dt>
        <dd>{userName(p.record.ownerId)}</dd>
        <dt>Live version</dt>
        <dd>{live ? `v${live}` : 'Not published yet'}</dd>
        <dt>Shapes</dt>
        <dd>
          {p.doc.shapes.length} / {MAX_SHAPES} · {linked} linked to assets
        </dd>
      </dl>
      {incoming.length > 0 && (
        <>
          <h3 className={styles.panelTitle}>Linked from</h3>
          <ul className={styles.issues}>
            {incoming.map((d) => (
              <li key={d.id}>
                {d.accessible ? (
                  <Link href={`/diagrams/${d.id}`}>
                    <Icon name="link" size={14} /> {d.name}
                  </Link>
                ) : (
                  <span className="ui-muted">
                    <Icon name="lock" size={14} /> {d.name} · {d.location}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      <h3 className={styles.panelTitle}>Checks</h3>
      {issues.length === 0 ? (
        <p className={styles.ok}>
          <Icon name="check" /> No problems found.
        </p>
      ) : (
        <ul className={styles.issues}>
          {issues.map((i, n) => (
            <li key={n} className={i.level === 'error' ? styles.issueError : styles.issueWarn}>
              <button
                onClick={() =>
                  i.id &&
                  p.onSelect(
                    p.doc.shapes.some((s) => s.id === i.id)
                      ? { kind: 'shape', id: i.id }
                      : { kind: 'connector', id: i.id },
                  )
                }
              >
                <Icon name="alert" size={14} /> {i.message}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className={styles.hint}>Select a shape or connection to see its details.</p>
    </div>
  );
}
