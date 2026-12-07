'use client';

import { useState } from 'react';

import { ROLE_LABEL, type AdminUser } from '@adp/diagram-model';

import { Icon } from '@/components/Icon';
import { Menu, MenuItem } from '@/components/ui';

import styles from './admin.module.css';
import { InviteLinkDialog } from './InviteLinkDialog';
import { UserDialog } from './UserDialog';
import { useUsers } from './useUsers';

const STATUS: Record<AdminUser['status'], string> = {
  active: 'Active',
  invited: 'Invited',
  locked: 'Locked (sign-in attempts)',
  disabled: 'Disabled',
};
const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

/** Users in the admin's locations. Head-office users are hidden from branch admins. */
export function UsersTab() {
  const u = useUsers();
  const [dialog, setDialog] = useState<{ user: AdminUser | null } | null>(null);

  return (
    <>
      <div className={styles.toolbar}>
        <p>Users get access to locations; access covers every location below. Nobody can change their own access.</p>
        <button className="ui-btn ui-btn--primary" onClick={() => setDialog({ user: null })}>
          <Icon name="plus" /> New user
        </button>
      </div>
      {u.error && <p className={styles.error}>{u.error}</p>}
      <div className={styles.card}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>User</th>
              <th>Role</th>
              <th>Locations</th>
              <th>Status</th>
              <th>Last sign-in</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {u.users === null && (
              <tr>
                <td colSpan={6} className={styles.empty}>
                  Loading…
                </td>
              </tr>
            )}
            {u.users?.map((x) => (
              <tr key={x.id}>
                <td>
                  {x.name}
                  <small>{x.email}</small>
                </td>
                <td>{ROLE_LABEL[x.role]}</td>
                <td>
                  <div className={styles.chips}>
                    {x.grants.map((g) => (
                      <span key={g.locationId} className="ui-chip">
                        {g.name}
                      </span>
                    ))}
                    {!x.grants.length && <span className="ui-muted">none</span>}
                  </div>
                </td>
                <td>
                  <span className={styles.status} data-status={x.status}>
                    {STATUS[x.status]}
                  </span>
                </td>
                <td>{date(x.lastSignInAt)}</td>
                <td>
                  {x.canManage && (
                    <Menu
                      label={
                        <>
                          <Icon name="more" />
                          <span className="ui-sr-only">Actions for {x.name}</span>
                        </>
                      }
                      triggerClassName="ui-btn--ghost ui-btn--icon"
                      align="end"
                    >
                      <MenuItem onSelect={() => setDialog({ user: x })}>Edit role and locations</MenuItem>
                      {x.status !== 'disabled' && (
                        <MenuItem onSelect={() => u.sendLink(x)}>
                          {x.status === 'invited' ? 'Send a new invite link' : 'Send a password reset link'}
                        </MenuItem>
                      )}
                      {x.status === 'locked' && <MenuItem onSelect={() => u.enable(x)}>Unlock sign-in</MenuItem>}
                      {x.status === 'disabled' ? (
                        <MenuItem onSelect={() => u.enable(x)}>Enable</MenuItem>
                      ) : (
                        <MenuItem onSelect={() => u.disable(x)}>Disable</MenuItem>
                      )}
                    </Menu>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <UserDialog
        open={!!dialog}
        user={dialog?.user ?? null}
        onClose={() => setDialog(null)}
        onSave={async (f) => {
          const err = await u.save(dialog?.user ?? null, f);
          if (!err) setDialog(null);
          return err;
        }}
      />
      <InviteLinkDialog link={u.link} onClose={u.clearLink} />
    </>
  );
}
