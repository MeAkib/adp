import type {
  Asset,
  CreateDiagramBody,
  CreateLocationBody,
  DiagramDoc,
  DiagramLinks,
  DiagramRecord,
  DiagramRef,
  DiagramSummary,
  LocationInfo,
  RestoreCheck,
  SaveDraftBody,
  UpdateLocationBody,
} from '@adp/diagram-model';

import { usesApi } from './http';
import { apiRepo } from './repo-api';
import { localRepo } from './repo-local';

export type { ChangeInfo, DiagramRecord, DiagramSummary, DraftInfo, LockInfo, VersionMeta } from '@adp/diagram-model';

/**
 * Where diagrams live. The screens call these commands and show the record they return;
 * they never decide the outcome (who may edit, approve …) themselves.
 *
 * Two implementations with the same rules and error codes:
 * - `apiRepo`   — the NestJS API (used when NEXT_PUBLIC_API_URL is set)
 * - `localRepo` — browser-only demo in localStorage (no server needed)
 * Both scope everything to the user's locations: outside them a diagram is "not found".
 */
export interface DiagramRepository {
  readonly kind: 'api' | 'local';
  list(): Promise<DiagramSummary[]>;
  /** null = not found (or outside the user's locations). */
  get(id: string): Promise<DiagramRecord | null>;
  versionDoc(id: string, version: number): Promise<DiagramDoc>;
  /** New diagram (empty, or from an import) as a draft locked by the current user. */
  create(body: CreateDiagramBody): Promise<DiagramRecord>;
  startEdit(id: string): Promise<DiagramRecord>;
  /** Autosave. Returns the server's save time. */
  saveDraft(id: string, body: SaveDraftBody): Promise<{ updatedAt: string }>;
  discardDraft(id: string): Promise<DiagramRecord>;
  submit(id: string, note: string): Promise<DiagramRecord>;
  withdraw(id: string): Promise<DiagramRecord>;
  approve(id: string): Promise<DiagramRecord>;
  returnChange(id: string, comment: string): Promise<DiagramRecord>;
  restore(id: string, version: number): Promise<DiagramRecord>;
  /** What restoring a version brings back, and what it does not. */
  restoreCheck(id: string, version: number): Promise<RestoreCheck>;

  /** Link targets as the user may see them (locked card when out of scope). */
  refs(ids: string[]): Promise<DiagramRef[]>;
  links(id: string): Promise<DiagramLinks>;

  // admin
  forceUnlock(id: string): Promise<DiagramRecord>;
  move(id: string, locationId: string): Promise<DiagramRecord>;
  remove(id: string, force?: boolean): Promise<void>;

  /** Location tree as this user sees it (own subtrees + ancestors for breadcrumbs). */
  locations(): Promise<LocationInfo[]>;
  createLocation?(body: CreateLocationBody): Promise<LocationInfo[]>;
  updateLocation?(id: string, body: UpdateLocationBody): Promise<LocationInfo[]>;
  deleteLocation?(id: string): Promise<LocationInfo[]>;
  moveLocationPreview?(id: string, parentId: string): Promise<{ losing: string[]; gaining: string[] }>;

  /** Assets in the user's locations, plus restricted cards for `include` ids from other locations. */
  assets(include?: string[]): Promise<Asset[]>;
  /** Replace the inventory (asset import). Browser demo only for now. */
  saveAssets?(assets: Asset[]): Promise<void>;
  /** Reset the demo data. Browser demo only (the API has `pnpm db:seed`). */
  resetDemo?(): Promise<void>;
}

export { RepoError, errorMessage } from './repo-error';

export const repo: DiagramRepository = usesApi ? apiRepo : localRepo;

export const liveVersion = (r: DiagramSummary) => r.liveVersion;
export const liveDoc = (r: DiagramRecord) => r.liveDoc;
