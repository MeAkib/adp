import { create } from 'zustand';

import {
  DEMO_USERS,
  ROLE_LABEL,
  can,
  demoScope,
  initialsOf,
  type CoverGrant,
  type DirectoryUser,
  type GrantInfo,
  type Principal,
  type UserRole,
} from '@adp/diagram-model';

export type Role = UserRole;
export { ROLE_LABEL };

/** The signed-in user as the screens need it. A Principal, so the shared policy (`can`) takes it. */
export interface User extends Principal {
  id: string;
  name: string;
  initials: string;
  role: Role;
  email: string;
  scope: string[];
  grants: GrantInfo[];
  covers: CoverGrant[];
}

/** Demo users (browser-only mode): same ids, roles and grants as the API seed. */
export const DEMO: User[] = DEMO_USERS.map((u) => ({
  id: u.id,
  name: u.name,
  initials: u.initials,
  role: u.role,
  email: u.email,
  scope: demoScope(u),
  grants: [],
  covers: [],
}));

/** Placeholder while the session loads (sees nothing, can do nothing). */
export const GUEST: User = { id: '', name: '', initials: '', role: 'viewer', email: '', scope: [], grants: [], covers: [] };

/** Names for ids in history, locks and reviews. Filled from the API (`/users/directory`) or the demo users. */
export const useDirectory = create<{ users: DirectoryUser[]; set: (u: DirectoryUser[]) => void }>()((set) => ({
  users: DEMO.map((u) => ({ id: u.id, name: u.name, initials: u.initials, role: u.role, active: true })),
  set: (users) => set({ users }),
}));

export const userById = (id: string | null | undefined) =>
  id ? useDirectory.getState().users.find((u) => u.id === id) : undefined;
export const userName = (id: string | null | undefined) => userById(id)?.name ?? (id ? 'Unknown user' : '—');
export const initials = (name: string) => initialsOf(name);

/** Edit right, optionally at one location. */
export const canEdit = (u: User, locationPath?: string) => can(u, 'edit', locationPath);
export const isAdmin = (u: User, locationPath?: string) => can(u, 'admin', locationPath);
