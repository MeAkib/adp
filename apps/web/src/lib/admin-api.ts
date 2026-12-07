import type {
  AdminUser,
  AuditEntry,
  CreateDelegationBody,
  CreateUserBody,
  DelegationInfo,
  InviteResult,
  UpdateUserBody,
} from '@adp/diagram-model';

import { api } from './http';

/** Admin screens (API mode only): users, leave cover, audit log. Locations are in the repository. */
export const adminApi = {
  users: () => api<AdminUser[]>('GET', '/users'),
  createUser: (b: CreateUserBody) => api<InviteResult>('POST', '/users', b),
  updateUser: (id: string, b: UpdateUserBody) => api<AdminUser>('PATCH', `/users/${id}`, b),
  disableUser: (id: string) => api<AdminUser>('POST', `/users/${id}/disable`),
  enableUser: (id: string) => api<AdminUser>('POST', `/users/${id}/enable`),
  sendLink: (id: string) => api<InviteResult>('POST', `/users/${id}/send-link`),

  delegations: () => api<DelegationInfo[]>('GET', '/delegations'),
  createDelegation: (b: CreateDelegationBody) => api<DelegationInfo[]>('POST', '/delegations', b),
  revokeDelegation: (id: string) => api<DelegationInfo[]>('DELETE', `/delegations/${id}`),

  audit: (q: { entityId?: string; before?: number } = {}) => {
    const p = new URLSearchParams();
    if (q.entityId) p.set('entityId', q.entityId);
    if (q.before) p.set('before', String(q.before));
    return api<AuditEntry[]>('GET', `/audit?${p}`);
  },
};
