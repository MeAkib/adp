import type {
  Asset,
  CreateDiagramBody,
  DiagramDoc,
  DiagramLinks,
  DiagramRecord,
  DiagramRef,
  DiagramSummary,
  LocationInfo,
  RestoreCheck,
  SaveDraftBody,
} from '@adp/diagram-model';

import { api } from './http';
import { RepoError } from './repo-error';

import type { DiagramRepository } from './repo';

const d = (id: string) => `/diagrams/${encodeURIComponent(id)}`;

/** The NestJS API. Identity is the session cookie; the server applies scope and rules. */
export const apiRepo: DiagramRepository = {
  kind: 'api',
  list: () => api<DiagramSummary[]>('GET', '/diagrams'),
  async get(id) {
    try {
      return await api<DiagramRecord>('GET', d(id));
    } catch (e) {
      // not found, outside my locations, or not a valid id (old bookmark from the browser demo)
      if (e instanceof RepoError && (e.code === 'not_found' || e.code === 'invalid_request')) return null;
      throw e;
    }
  },
  versionDoc: (id, version) => api<DiagramDoc>('GET', `${d(id)}/versions/${version}`),
  create: (body: CreateDiagramBody) => api<DiagramRecord>('POST', '/diagrams', body),
  startEdit: (id) => api<DiagramRecord>('POST', `${d(id)}/edit`),
  saveDraft: (id, body: SaveDraftBody) => api<{ updatedAt: string }>('PUT', `${d(id)}/draft`, body),
  discardDraft: (id) => api<DiagramRecord>('DELETE', `${d(id)}/draft`),
  submit: (id, note) => api<DiagramRecord>('POST', `${d(id)}/submit`, { note }),
  withdraw: (id) => api<DiagramRecord>('POST', `${d(id)}/withdraw`),
  approve: (id) => api<DiagramRecord>('POST', `${d(id)}/approve`),
  returnChange: (id, comment) => api<DiagramRecord>('POST', `${d(id)}/return`, { comment }),
  restore: (id, version) => api<DiagramRecord>('POST', `${d(id)}/restore`, { version }),
  restoreCheck: (id, version) => api<RestoreCheck>('GET', `${d(id)}/versions/${version}/restore-check`),

  refs: (ids) => (ids.length ? api<DiagramRef[]>('GET', `/diagrams/refs?ids=${ids.map(encodeURIComponent).join(',')}`) : Promise.resolve([])),
  links: (id) => api<DiagramLinks>('GET', `${d(id)}/links`),

  forceUnlock: (id) => api<DiagramRecord>('POST', `${d(id)}/unlock`),
  move: (id, locationId) => api<DiagramRecord>('POST', `${d(id)}/move`, { locationId }),
  remove: (id, force) => api<void>('DELETE', `${d(id)}${force ? '?force=true' : ''}`),

  locations: () => api<LocationInfo[]>('GET', '/locations'),
  createLocation: (body) => api<LocationInfo[]>('POST', '/locations', body),
  updateLocation: (id, body) => api<LocationInfo[]>('PATCH', `/locations/${id}`, body),
  deleteLocation: (id) => api<LocationInfo[]>('DELETE', `/locations/${id}`),
  moveLocationPreview: (id, parentId) =>
    api<{ losing: string[]; gaining: string[] }>('GET', `/locations/${id}/move-preview?parentId=${parentId}`),

  assets: (include = []) =>
    api<Asset[]>('GET', `/assets${include.length ? `?include=${include.map(encodeURIComponent).join(',')}` : ''}`),
};
