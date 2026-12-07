'use client';

import { useState } from 'react';

import { can, isUnder, type LocationInfo } from '@adp/diagram-model';

import { Icon } from '@/components/Icon';
import { LocationSelect } from '@/components/locations/LocationSelect';
import { setLocations, useLocations } from '@/components/locations/useLocations';
import { Dialog, DialogClose, DialogFooter, Menu, MenuItem } from '@/components/ui';
import { errorMessage, repo } from '@/lib/repo';
import { useCurrentUser } from '@/lib/session';

import styles from './admin.module.css';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

type Edit =
  | { kind: 'add'; parent: LocationInfo }
  | { kind: 'rename'; node: LocationInfo }
  | { kind: 'move'; node: LocationInfo };

/** The location tree. Admins change the part inside their own locations. */
export function LocationsTab() {
  const me = useCurrentUser();
  const { tree, error: loadError } = useLocations();
  const [edit, setEdit] = useState<Edit | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<LocationInfo[]> | undefined) => {
    setError(null);
    try {
      const list = await fn();
      if (list) setLocations(list);
      setEdit(null);
      return null;
    } catch (e) {
      return errorMessage(e);
    }
  };

  return (
    <>
      <div className={styles.toolbar}>
        <p>Diagrams, assets and user access hang off this tree. Access to a location covers everything below it.</p>
      </div>
      {(error || loadError) && <p className={styles.error}>{error ?? loadError}</p>}
      <div className={styles.card}>
        <ul className={styles.tree}>
          {tree.map((l) => (
            <li key={l.id} className={styles.node} data-out={!l.inScope} style={{ paddingLeft: 14 + l.depth * 20 }}>
              <Icon name="pin" />
              <span className={styles.nodeName}>{l.name}</span>
              <span className={styles.nodeMeta}>
                {l.inScope ? `${plural(l.diagramCount, 'diagram')} · ${plural(l.assetCount, 'asset')}` : 'above your locations'}
              </span>
              {can(me, 'admin', l.path) && (
                <Menu
                  label={
                    <>
                      <Icon name="more" />
                      <span className="ui-sr-only">Actions for {l.name}</span>
                    </>
                  }
                  triggerClassName="ui-btn--ghost ui-btn--icon"
                >
                  <MenuItem onSelect={() => setEdit({ kind: 'add', parent: l })}>Add a location inside</MenuItem>
                  <MenuItem onSelect={() => setEdit({ kind: 'rename', node: l })}>Rename</MenuItem>
                  {l.parentId && <MenuItem onSelect={() => setEdit({ kind: 'move', node: l })}>Move…</MenuItem>}
                  {l.parentId && (
                    <MenuItem
                      onSelect={() =>
                        window.confirm(`Delete ${l.name}? Only empty locations can be deleted.`) &&
                        void run(() => repo.deleteLocation?.(l.id)).then(setError)
                      }
                    >
                      Delete
                    </MenuItem>
                  )}
                </Menu>
              )}
            </li>
          ))}
        </ul>
      </div>
      {edit && <EditLocationDialog edit={edit} tree={tree} onClose={() => setEdit(null)} run={run} />}
    </>
  );
}

function EditLocationDialog(p: {
  edit: Edit;
  tree: (LocationInfo & { depth: number })[];
  onClose: () => void;
  run: (fn: () => Promise<LocationInfo[]> | undefined) => Promise<string | null>;
}) {
  const me = useCurrentUser();
  const { edit } = p;
  const [name, setName] = useState(edit.kind === 'rename' ? edit.node.name : '');
  const [parentId, setParentId] = useState('');
  const [preview, setPreview] = useState<{ losing: string[]; gaining: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const title = edit.kind === 'add' ? `New location in ${edit.parent.name}` : edit.kind === 'rename' ? 'Rename location' : `Move ${edit.node.name}`;

  const pickParent = async (id: string) => {
    setParentId(id);
    setPreview(null);
    if (edit.kind === 'move' && id) {
      try {
        setPreview((await repo.moveLocationPreview?.(edit.node.id, id)) ?? null);
      } catch (e) {
        setError(errorMessage(e));
      }
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const err =
      edit.kind === 'add'
        ? await p.run(() => repo.createLocation?.({ name, parentId: edit.parent.id }))
        : edit.kind === 'rename'
          ? await p.run(() => repo.updateLocation?.(edit.node.id, { name }))
          : await p.run(() => repo.updateLocation?.(edit.node.id, { parentId }));
    setError(err);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && p.onClose()} title={title}>
      <form onSubmit={(e) => void save(e)}>
        {error && <p className={styles.error}>{error}</p>}
        {edit.kind !== 'move' ? (
          <label className="ui-field">
            <span>Name</span>
            <input className="ui-input" required value={name} onChange={(e) => setName(e.target.value)} />
          </label>
        ) : (
          <>
            <label className="ui-field">
              <span>New parent</span>
              <LocationSelect
                tree={p.tree}
                value={parentId}
                onChange={(id) => void pickParent(id)}
                placeholder="Choose…"
                selectable={(l) => can(me, 'admin', l.path) && !isUnder(l.path, edit.node.path) && l.id !== edit.node.parentId}
              />
            </label>
            {preview && (
              <p className={styles.note}>
                {preview.gaining.length ? `Gain access: ${preview.gaining.join(', ')}. ` : ''}
                {preview.losing.length ? `Lose access: ${preview.losing.join(', ')}.` : ''}
                {!preview.gaining.length && !preview.losing.length && 'Nobody gains or loses access.'}
              </p>
            )}
          </>
        )}
        <DialogFooter>
          <DialogClose>Cancel</DialogClose>
          <button className="ui-btn ui-btn--primary" disabled={edit.kind === 'move' && !parentId}>
            {edit.kind === 'add' ? 'Add' : edit.kind === 'rename' ? 'Rename' : 'Move'}
          </button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}
