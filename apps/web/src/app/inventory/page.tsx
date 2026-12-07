'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import { DATA_CLASS_LABEL, SHAPE_CATALOG, shapeInfo, type Asset } from '@adp/diagram-model';

import styles from '@/app/diagrams/diagrams.module.css';
import { Icon } from '@/components/Icon';
import { errorMessage, repo } from '@/lib/repo';
import { useCurrentUser } from '@/lib/session';
import { canEdit } from '@/lib/users';

/** Read-only inventory list. Full inventory management (hierarchy, filters, edit) comes with the API. */
export default function InventoryPage() {
  const user = useCurrentUser();
  const [assets, setAssets] = useState<Asset[] | null>(null);
  const [query, setQuery] = useState('');
  const [type, setType] = useState('');

  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    repo
      .assets()
      .then(setAssets)
      .catch((e) => setError(errorMessage(e)));
  }, []);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (assets ?? [])
      .filter((a) => !type || a.type === type)
      .filter(
        (a) => !q || [a.id, a.name, a.location, ...Object.values(a.attrs)].some((v) => v.toLowerCase().includes(q)),
      )
      .sort((a, b) => a.id.localeCompare(b.id));
  }, [assets, query, type]);

  return (
    <main className={styles.page}>
      <div className={styles.head}>
        <div>
          <h1>Asset inventory</h1>
          <p className="ui-muted">
            {assets ? `${assets.length} assets` : (error ?? 'Loading…')} · shapes on diagrams link to these records.
          </p>
        </div>
        <div className={styles.actions}>
          <label className={styles.search}>
            <Icon name="search" />
            <input
              placeholder="Search ID, name, location, IP…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search assets"
            />
          </label>
          <select
            className="ui-select"
            style={{ width: 160 }}
            value={type}
            onChange={(e) => setType(e.target.value)}
            aria-label="Filter by type"
          >
            <option value="">All types</option>
            {SHAPE_CATALOG.filter((s) => s.type !== 'zone').map((s) => (
              <option key={s.type} value={s.type}>
                {s.label}
              </option>
            ))}
          </select>
          <Link
            href="/inventory/import"
            className="ui-btn ui-btn--primary"
            aria-disabled={!canEdit(user)}
            onClick={(e) => !canEdit(user) && e.preventDefault()}
            title={canEdit(user) ? undefined : 'Only editors and admins can import'}
          >
            <Icon name="download" /> Import from Excel
          </Link>
        </div>
      </div>

      <div className={styles.card}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Asset ID</th>
              <th>Name</th>
              <th>Type</th>
              <th>Location</th>
              <th>Data classes</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {assets !== null && rows.length === 0 && (
              <tr>
                <td colSpan={6} className={styles.empty}>
                  No assets match.
                </td>
              </tr>
            )}
            {rows.map((a) => (
              <tr key={a.id}>
                <td className="ui-mono">{a.id}</td>
                <td>
                  <strong>{a.name}</strong>
                </td>
                <td>{shapeInfo(a.type).label}</td>
                <td className="ui-muted">{a.location}</td>
                <td>
                  <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    {a.dataClasses.length ? (
                      a.dataClasses.map((d) => (
                        <span key={d} className={`ui-chip ui-chip--${d}`}>
                          {DATA_CLASS_LABEL[d]}
                        </span>
                      ))
                    ) : (
                      <span className="ui-muted">Unclassified</span>
                    )}
                  </span>
                </td>
                <td className="ui-muted" style={{ fontSize: 12 }}>
                  {Object.entries(a.attrs)
                    .slice(0, 3)
                    .map(([k, v]) => `${k}: ${v}`)
                    .join(' · ')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
