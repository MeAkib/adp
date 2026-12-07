'use client';

import { useEffect, useState } from 'react';

import { can } from '@adp/diagram-model';

import { LocationSelect } from '@/components/locations/LocationSelect';
import { useLocations } from '@/components/locations/useLocations';
import { Dialog, DialogClose, DialogFooter } from '@/components/ui';
import { useCurrentUser } from '@/lib/session';

/** Name + location (only locations where the user can edit). */
export function NewDiagramDialog(p: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  busy: boolean;
  defaultLocationId?: string;
  onCreate: (name: string, locationId: string) => void;
}) {
  const me = useCurrentUser();
  const { tree } = useLocations();
  const editable = tree.filter((l) => can(me, 'edit', l.path));
  const [locationId, setLocationId] = useState('');

  useEffect(() => {
    if (!p.open) return;
    const preferred = editable.find((l) => l.id === p.defaultLocationId) ?? editable.at(-1);
    setLocationId(preferred?.id ?? '');
  }, [p.open]);

  return (
    <Dialog
      open={p.open}
      onOpenChange={p.onOpenChange}
      title="New diagram"
      description="Start with an empty canvas. You can link shapes to assets as you draw."
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const name = String(new FormData(e.currentTarget).get('name') ?? '').trim();
          if (name && locationId) p.onCreate(name, locationId);
        }}
      >
        <label className="ui-field">
          <span>Name</span>
          <input name="name" className="ui-input" required maxLength={120} placeholder="e.g. Sydney_DC_Network" />
        </label>
        <label className="ui-field">
          <span>Location</span>
          <LocationSelect tree={tree} value={locationId} onChange={setLocationId} selectable={(l) => can(me, 'edit', l.path)} />
        </label>
        <DialogFooter>
          <DialogClose>Cancel</DialogClose>
          <button type="submit" className="ui-btn ui-btn--primary" disabled={p.busy || !locationId}>
            {p.busy ? 'Creating…' : 'Create'}
          </button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}
