'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { can } from '@adp/diagram-model';

import { Icon } from '@/components/Icon';
import { LocationSelect } from '@/components/locations/LocationSelect';
import { useLocations } from '@/components/locations/useLocations';
import { Dialog, DialogClose, DialogFooter, Menu, MenuItem } from '@/components/ui';
import { RepoError, errorMessage, repo, type DiagramRecord } from '@/lib/repo';
import { isAdmin, userName, type User } from '@/lib/users';

/** Admin menu on a diagram: release someone's lock, move it to another location, delete it. */
export function AdminActions(p: {
  record: DiagramRecord;
  user: User;
  show: (r: DiagramRecord) => void;
  setError: (m: string | null) => void;
}) {
  const router = useRouter();
  const { tree } = useLocations();
  const [moveOpen, setMoveOpen] = useState(false);
  const [target, setTarget] = useState('');
  const { record: r } = p;
  if (!isAdmin(p.user, r.locationPath)) return null;

  const run = async (fn: () => Promise<DiagramRecord>) => {
    p.setError(null);
    try {
      p.show(await fn());
    } catch (e) {
      p.setError(errorMessage(e));
    }
  };

  const remove = async () => {
    if (!window.confirm(`Delete ${r.name}? An admin can restore it from the database; links to it will show as missing.`)) return;
    try {
      await repo.remove(r.id);
    } catch (e) {
      if (!(e instanceof RepoError && e.code === 'conflict' && window.confirm(`${e.message}\n\nDelete anyway?`))) {
        return p.setError(errorMessage(e));
      }
      try {
        await repo.remove(r.id, true);
      } catch (e2) {
        return p.setError(errorMessage(e2));
      }
    }
    router.push('/diagrams');
  };

  return (
    <>
      <Menu
        label={
          <>
            <Icon name="more" />
            <span className="ui-sr-only">Admin actions</span>
          </>
        }
        triggerClassName="ui-btn--icon"
      >
        <MenuItem
          disabled={!r.lock}
          onSelect={() =>
            window.confirm(`Release ${userName(r.lock?.userId)}'s edit lock? Their draft is kept.`) &&
            void run(() => repo.forceUnlock(r.id))
          }
        >
          Release edit lock
        </MenuItem>
        <MenuItem disabled={r.change?.status === 'pending'} onSelect={() => setMoveOpen(true)}>
          Move to another location…
        </MenuItem>
        <MenuItem disabled={r.change?.status === 'pending'} onSelect={() => void remove()}>
          Delete diagram
        </MenuItem>
      </Menu>
      <Dialog open={moveOpen} onOpenChange={setMoveOpen} title={`Move ${r.name}`} description={`Now in ${r.location}. People lose or gain access by location.`}>
        <label className="ui-field">
          <span>New location</span>
          <LocationSelect
            tree={tree}
            value={target}
            onChange={setTarget}
            placeholder="Choose…"
            selectable={(l) => can(p.user, 'admin', l.path) && l.id !== r.locationId}
          />
        </label>
        <DialogFooter>
          <DialogClose>Cancel</DialogClose>
          <button
            className="ui-btn ui-btn--primary"
            disabled={!target}
            onClick={() => {
              setMoveOpen(false);
              void run(() => repo.move(r.id, target));
            }}
          >
            Move
          </button>
        </DialogFooter>
      </Dialog>
    </>
  );
}
