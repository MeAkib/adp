'use client';

import { useCallback, useEffect, useState } from 'react';

import type { AdminUser, InviteResult } from '@adp/diagram-model';

import { adminApi } from '@/lib/admin-api';
import { errorMessage } from '@/lib/repo';
import { loadDirectory } from '@/lib/session';

import type { UserForm } from './UserDialog';

/** Admin user list + commands. Each command returns the changed user; the list updates in place. */
export function useUsers() {
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setUsers(await adminApi.users());
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);
  useEffect(() => void load(), [load]);

  const put = (u: AdminUser) => setUsers((list) => (list ? list.map((x) => (x.id === u.id ? u : x)) : list));
  const invited = (r: InviteResult) => {
    if (r.link) setLink(r.link);
    void loadDirectory();
  };
  const run = async <T,>(fn: () => Promise<T>, after: (r: T) => void) => {
    setError(null);
    try {
      after(await fn());
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return {
    users,
    error,
    setError,
    link,
    clearLink: () => setLink(null),
    /** Returns an error message for the dialog, or null when saved. */
    async save(existing: AdminUser | null, f: UserForm): Promise<string | null> {
      try {
        if (existing) {
          put(await adminApi.updateUser(existing.id, { name: f.name, role: f.role, locationIds: f.locationIds }));
        } else {
          const r = await adminApi.createUser(f);
          setUsers((list) => [...(list ?? []), r.user].sort((a, b) => a.name.localeCompare(b.name)));
          invited(r);
        }
        void loadDirectory();
        return null;
      } catch (e) {
        return errorMessage(e);
      }
    },
    disable: (u: AdminUser) =>
      window.confirm(`Disable ${u.name}? They are signed out at once; their edit locks are released.`) &&
      void run(() => adminApi.disableUser(u.id), put),
    enable: (u: AdminUser) => void run(() => adminApi.enableUser(u.id), put),
    sendLink: (u: AdminUser) =>
      void run(
        () => adminApi.sendLink(u.id),
        (r) => {
          put(r.user);
          if (r.link) setLink(r.link);
          else window.alert(`A ${u.status === 'invited' ? 'new invite' : 'password reset'} link was emailed to ${u.email}.`);
        },
      ),
  };
}
