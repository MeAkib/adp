'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import { useLinkTargets } from '@/components/editor/hooks/useLinkRefs';
import { Icon } from '@/components/Icon';
import { repo, type DiagramSummary } from '@/lib/repo';


import styles from './inspector.module.css';

/**
 * A diagram-link shape: which diagram it opens. The picker lists diagrams in your locations.
 * A target outside your locations shows as a locked card (name and location only).
 */
export function LinkTarget(p: { selfId: string; linkId?: string; editable: boolean; onChange: (linkId: string) => void }) {
  const { refs, ensure } = useLinkTargets();
  const [options, setOptions] = useState<DiagramSummary[] | null>(null);
  const ref = p.linkId ? refs.get(p.linkId) : undefined;

  useEffect(() => {
    if (p.editable && options === null) void repo.list().then(setOptions, () => setOptions([]));
  }, [p.editable, options]);

  return (
    <div>
      {p.linkId && (
        <div className={styles.assetCard}>
          {!ref ? (
            <p className="ui-muted">Loading…</p>
          ) : !ref.name ? (
            <p className={styles.issueError}>
              <Icon name="alert" size={14} /> The linked diagram no longer exists.
            </p>
          ) : ref.accessible ? (
            <>
              <strong>{ref.name}</strong>
              <div className="ui-muted">{ref.location}</div>
              <Link href={`/diagrams/${ref.id}`} className={`ui-btn ${styles.openLink}`}>
                <Icon name="open" /> Open linked diagram
              </Link>
            </>
          ) : (
            <>
              <strong>
                <Icon name="lock" size={14} /> {ref.name}
              </strong>
              <div className="ui-muted">{ref.location} — outside your locations. You cannot open it.</div>
            </>
          )}
        </div>
      )}
      {p.editable && (
        <label className="ui-field">
          <span>{p.linkId ? 'Change target' : 'Diagram to open'}</span>
          <select
            className="ui-select"
            value={ref?.accessible || !p.linkId ? (p.linkId ?? '') : ''}
            onChange={(e) => {
              p.onChange(e.target.value);
              if (e.target.value) void ensure([e.target.value]);
            }}
          >
            <option value="">{options === null ? 'Loading…' : 'Choose a diagram…'}</option>
            {options
              ?.filter((d) => d.id !== p.selfId)
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} · {d.location}
                </option>
              ))}
          </select>
        </label>
      )}
      <p className={styles.hint}>
        Link shapes connect diagrams (for example a WAN diagram to each data centre). People without access to the
        target see a locked card.
      </p>
    </div>
  );
}
