'use client';

import { useEffect, useState } from 'react';

import { ROLES, ROLE_LABEL, can, type AdminUser, type UserRole } from '@adp/diagram-model';

import { LocationChecklist } from '@/components/locations/LocationSelect';
import { useLocations } from '@/components/locations/useLocations';
import { Dialog, DialogClose, DialogFooter } from '@/components/ui';
import { useCurrentUser } from '@/lib/session';

import styles from './admin.module.css';

export interface UserForm {
  name: string;
  email: string;
  role: UserRole;
  locationIds: string[];
}

/** Create a user (sends an invite) or change name, role and locations. */
export function UserDialog(p: {
  open: boolean;
  user: AdminUser | null;
  onClose: () => void;
  onSave: (form: UserForm) => Promise<string | null>;
}) {
  const me = useCurrentUser();
  const { tree } = useLocations();
  const [form, setForm] = useState<UserForm>({ name: '', email: '', role: 'viewer', locationIds: [] });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!p.open) return;
    setError(null);
    setForm(
      p.user
        ? { name: p.user.name, email: p.user.email, role: p.user.role, locationIds: p.user.grants.map((g) => g.locationId) }
        : { name: '', email: '', role: 'viewer', locationIds: [] },
    );
  }, [p.open, p.user]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(await p.onSave(form));
    setBusy(false);
  };

  return (
    <Dialog
      open={p.open}
      onOpenChange={(o) => !o && p.onClose()}
      title={p.user ? `Edit ${p.user.name}` : 'New user'}
      description={p.user ? undefined : 'They get an email with a link to set their password.'}
    >
      <form onSubmit={(e) => void save(e)}>
        {error && <p className={styles.error}>{error}</p>}
        <div className={styles.row}>
          <label className="ui-field">
            <span>Name</span>
            <input className="ui-input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </label>
          <label className="ui-field">
            <span>Role</span>
            <select className="ui-select" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABEL[r]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="ui-field">
          <span>Email</span>
          <input
            className="ui-input"
            type="email"
            required
            readOnly={!!p.user}
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
        </label>
        <div className="ui-field">
          <span>Locations (access covers everything below)</span>
          <LocationChecklist
            className={styles.checklist}
            tree={tree}
            value={form.locationIds}
            onChange={(locationIds) => setForm({ ...form, locationIds })}
            selectable={(l) => can(me, 'admin', l.path)}
          />
        </div>
        <DialogFooter>
          <DialogClose>Cancel</DialogClose>
          <button className="ui-btn ui-btn--primary" disabled={busy || !form.locationIds.length}>
            {p.user ? 'Save' : 'Create and invite'}
          </button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}
