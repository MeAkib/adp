import type { ApiError } from '@adp/diagram-model';

import { RepoError } from './repo-error';

/** API base URL. Empty = browser-only demo (no server). Baked in at build time. */
export const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/$/, '');
export const usesApi = API_BASE !== '';

type Unauthorized = () => void;
let onUnauthorized: Unauthorized = () => undefined;
/** The session store registers this: a 401 means "signed out" (expired or disabled). */
export const setUnauthorizedHandler = (fn: Unauthorized) => {
  onUnauthorized = fn;
};

/**
 * fetch() for the API: sends the session cookie, the CSRF client header, JSON in and out,
 * and turns error bodies into RepoError (stable `code` + a message the user can read).
 */
export async function api<T>(method: string, path: string, body?: unknown, opt: { quiet401?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = { 'x-adp-client': 'web' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'include',
      cache: 'no-store',
    });
  } catch {
    throw new RepoError('network', 'Cannot reach the server. Check your connection.');
  }
  if (res.status === 204) return undefined as T;
  if (res.ok) return (await res.json()) as T;
  const err = (await res.json().catch(() => null)) as Partial<ApiError> | null;
  if (res.status === 401 && !opt.quiet401) onUnauthorized();
  if (err?.code && err.message) throw new RepoError(err.code, err.message);
  if (res.status >= 500) throw new RepoError('server', 'The server had a problem. Try again in a moment.');
  throw new RepoError('invalid_request', err?.message ?? `Request failed (${res.status}).`);
}
