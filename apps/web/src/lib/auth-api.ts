import type { SessionUser } from '@adp/diagram-model';

import { api } from './http';
import { loadDirectory, useSession } from './session';

const signedIn = (u: SessionUser) => {
  useSession.getState().setApiUser(u);
  void loadDirectory();
  return u;
};

/** Sign-in, sign-out and passwords (API mode). */
export const authApi = {
  signIn: async (email: string, password: string) =>
    signedIn(await api<SessionUser>('POST', '/auth/sign-in', { email, password }, { quiet401: true })),
  async signOut() {
    try {
      await api<void>('POST', '/auth/sign-out');
    } finally {
      useSession.getState().setApiUser(null);
    }
  },
  checkToken: (token: string) =>
    api<{ purpose: 'invite' | 'reset'; name: string; email: string }>('GET', `/auth/token?token=${encodeURIComponent(token)}`),
  setPassword: async (token: string, password: string) =>
    signedIn(await api<SessionUser>('POST', '/auth/set-password', { token, password })),
  forgotPassword: (email: string) => api<void>('POST', '/auth/forgot-password', { email }),
  changePassword: (current: string, password: string) => api<void>('POST', '/auth/change-password', { current, password }),
};
