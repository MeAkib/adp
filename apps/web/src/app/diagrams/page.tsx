'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { NewDiagramDialog } from '@/components/diagrams/NewDiagramDialog';
import { Icon } from '@/components/Icon';
import { LocationSelect } from '@/components/locations/LocationSelect';
import { useLocations } from '@/components/locations/useLocations';
import { StatusChip } from '@/components/StatusChip';
import { errorMessage, liveVersion, repo, type DiagramSummary } from '@/lib/repo';
import { useCurrentUser } from '@/lib/session';
import { canEdit, userName } from '@/lib/users';

import styles from './diagrams.module.css';

const fmt = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function DiagramsPage() {
  const router = useRouter();
  const user = useCurrentUser();
  const [records, setRecords] = useState<DiagramSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [newOpen, setNewOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [locationId, setLocationId] = useState('');
  const { tree, label } = useLocations();
  const filterPath = tree.find((l) => l.id === locationId)?.path;
  // editor somewhere in my locations
  const mayCreate = canEdit(user) && user.scope.length > 0;

  const load = useCallback(async () => {
    setError(null);
    try {
      setRecords(await repo.list());
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  // reload when the demo user changes (different locations)
  useEffect(() => void load(), [load, user.id]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (records ?? []).filter(
      (r) =>
        (!filterPath || r.locationPath.startsWith(filterPath)) &&
        (!q ||
          r.name.toLowerCase().includes(q) ||
          r.folder.toLowerCase().includes(q) ||
          r.location.toLowerCase().includes(q)),
    );
  }, [records, query, filterPath]);

  async function createDiagram(name: string, locationId: string) {
    setCreating(true);
    try {
      const record = await repo.create({ name, locationId });
      router.push(`/diagrams/${record.id}`);
    } catch (e) {
      setNewOpen(false);
      setError(errorMessage(e));
    } finally {
      setCreating(false);
    }
  }

  return (
    <main className={styles.page}>
      <div className={styles.head}>
        <div>
          <h1>Diagrams</h1>
          <p className="ui-muted">Architecture diagrams linked to the asset inventory.</p>
        </div>
        <div className={styles.actions}>
          <label className={styles.locationFilter}>
            <span className="ui-sr-only">Location</span>
            <LocationSelect
              tree={tree}
              value={locationId}
              onChange={setLocationId}
              placeholder="All my locations"
              selectable={(l) => l.inScope}
            />
          </label>
          <label className={styles.search}>
            <Icon name="search" />
            <input
              placeholder="Search name, folder or location"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search diagrams"
            />
          </label>
          <Link
            href="/diagrams/import"
            className="ui-btn"
            aria-disabled={!mayCreate}
            onClick={(e) => !mayCreate && e.preventDefault()}
            title={mayCreate ? 'Import a diagrams.net or Visio file' : 'Only editors can import diagrams'}
          >
            <Icon name="download" /> Import
          </Link>
          <button
            className="ui-btn ui-btn--primary"
            disabled={!mayCreate}
            title={mayCreate ? undefined : 'Only editors can create diagrams'}
            onClick={() => setNewOpen(true)}
          >
            <Icon name="plus" /> New diagram
          </button>
        </div>
      </div>

      <div className={styles.card}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Name</th>
              <th>Folder</th>
              <th>Location</th>
              <th>Status</th>
              <th>Live</th>
              <th>Owner</th>
              <th>Updated</th>
            </tr>
          </thead>
          <tbody>
            {records === null && (
              <tr>
                <td colSpan={7} className={styles.empty}>
                  {error ? (
                    <>
                      {error}{' '}
                      <button className="ui-btn" onClick={() => void load()}>
                        Try again
                      </button>
                    </>
                  ) : (
                    'Loading…'
                  )}
                </td>
              </tr>
            )}
            {records !== null && rows.length === 0 && (
              <tr>
                <td colSpan={7} className={styles.empty}>
                  {query || locationId ? 'No diagrams match the search.' : 'No diagrams in your locations yet.'}
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <Link href={`/diagrams/${r.id}`} className={styles.name}>
                    <Icon name="file" /> {r.name}
                  </Link>
                </td>
                <td className="ui-muted">{r.folder}</td>
                <td className="ui-muted" title={label(r.locationPath)}>
                  {r.location}
                </td>
                <td>
                  <StatusChip record={r} />
                </td>
                <td className="ui-mono">{liveVersion(r) ? `v${liveVersion(r)}` : '—'}</td>
                <td>{userName(r.ownerId)}</td>
                <td className="ui-muted">{fmt(r.updatedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {records !== null && error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      <p className={styles.foot}>
        {repo.resetDemo ? (
          <>
            Browser-only demo: data is stored in this browser.{' '}
            <button
              className={styles.reset}
              onClick={async () => {
                await repo.resetDemo?.();
                await load();
              }}
            >
              Reset demo data
            </button>
          </>
        ) : (
          <>Data is stored on the server. Reset it with `pnpm db:seed`.</>
        )}
      </p>

      <NewDiagramDialog
        open={newOpen}
        onOpenChange={setNewOpen}
        busy={creating}
        defaultLocationId={locationId}
        onCreate={(name, loc) => void createDiagram(name, loc)}
      />
    </main>
  );
}
