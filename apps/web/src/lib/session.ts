'use client';

import { useMemo } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import type { DirectoryUser, SessionUser } from '@adp/diagram-model';

import { api, setUnauthorizedHandler, usesApi } from './http';
import { DEMO, GUEST, useDirectory, type User } from './users';

export type SessionStatus = 'unknown' | 'signed-in' | 'signed-out';

interface SessionState {
  status: SessionStatus;
  /** API mode: the signed-in user from /auth/me. */
  apiUser: SessionUser | null;
  /** Browser-only demo: the user picked in the header. */
  demoUserId: string;
  setDemoUser: (id: string) => void;
  setApiUser: (u: SessionUser | null) => void;
}

/**
 * Who is signed in.
 * - API mode: a real session (httpOnly cookie). `loadSession()` asks the server; a 401 anywhere signs out.
 * - Browser-only demo: pick any demo user in the header (no passwords).
 */
export const useSession = create<SessionState>()(
  persist(
    (set) => ({
      status: usesApi ? 'unknown' : 'signed-in',
      apiUser: null,
      demoUserId: DEMO[0].id,
      setDemoUser: (demoUserId) => set({ demoUserId }),
      setApiUser: (apiUser) => set({ apiUser, status: apiUser ? 'signed-in' : 'signed-out' }),
    }),
    // only the demo choice is stored; the API session lives in the cookie
    { name: 'adp.session', partialize: (s) => ({ demoUserId: s.demoUserId }) },
  ),
);

setUnauthorizedHandler(() => {
  if (useSession.getState().status !== 'signed-out') useSession.getState().setApiUser(null);
});

const fromApi = (u: SessionUser): User => ({
  id: u.id,
  name: u.name,
  initials: u.initials,
  role: u.role,
  email: u.email,
  scope: u.scope,
  grants: u.grants,
  covers: u.covers,
});

function resolve(s: SessionState): User {
  if (usesApi) return s.apiUser ? fromApi(s.apiUser) : GUEST;
  return DEMO.find((u) => u.id === s.demoUserId) ?? DEMO[0];
}

/** Stable object per signed-in user (safe as a hook dependency). */
export function useCurrentUser(): User {
  const apiUser = useSession((s) => s.apiUser);
  const demoUserId = useSession((s) => s.demoUserId);
  return useMemo(() => resolve({ ...useSession.getState(), apiUser, demoUserId }), [apiUser, demoUserId]);
}

/** Server settings (approval steps …). Defaults for the browser-only demo. */
export function useSettings(): SessionUser['settings'] {
  const apiUser = useSession((s) => s.apiUser);
  return apiUser?.settings ?? { approvalSteps: 1, lockIdleMinutes: 480, mailConfigured: false };
}

/** Current user outside React (repositories). */
export const currentUser = (): User => resolve(useSession.getState());
export const currentUserId = () => currentUser().id;

/** Ask the server who is signed in, and load the name directory. API mode only. */
export async function loadSession(): Promise<void> {
  if (!usesApi) return;
  try {
    const me = await api<SessionUser>('GET', '/auth/me', undefined, { quiet401: true });
    useSession.getState().setApiUser(me);
    void loadDirectory();
  } catch {
    useSession.getState().setApiUser(null);
  }
}

export async function loadDirectory() {
  if (!usesApi) return;
  try {
    useDirectory.getState().set(await api<DirectoryUser[]>('GET', '/users/directory'));
  } catch {
    // names fall back to "Unknown user"
  }
}
