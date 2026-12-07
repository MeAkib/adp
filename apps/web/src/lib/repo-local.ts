import {
  DEMO_LOCATIONS,
  SAMPLE_ASSETS,
  applyAssetEdits,
  can,
  changeLabel,
  demoLocationByName,
  inScope,
  lockExpired,
  newId,
  pathIds,
  reviewRights,
  validateDoc,
  linkTargets,
  type Asset,
  type DiagramRecord,
  type LocationInfo,
} from '@adp/diagram-model';

import { RepoError } from './repo-error';
import {
  ASSETS_KEY,
  KEY,
  OLD_KEYS,
  liveOf,
  loadAssets,
  loadStore,
  locationOf,
  lockFor,
  now,
  pendingOf,
  seed,
  toRecord,
  write,
  type LocalChange,
  type LocalDiagram,
  type Store,
} from './repo-local-store';
import { currentUser } from './session';

import type { DiagramRepository } from './repo';
import type { User } from './users';

/*
 * Browser-only demo: same commands, rules, scope and error codes as the API
 * (apps/api/src/diagrams/diagrams.service.ts), stored in localStorage. The rules come from the
 * shared policy in @adp/diagram-model, so the two cannot drift on who-may-do-what.
 * One-step approval only; no sign-in (pick a demo user in the header); no user admin.
 */

const fail = (code: ConstructorParameters<typeof RepoError>[0], message: string) => new RepoError(code, message);
/** Same comparison as the API: key order must not matter. */
const stable = (v: unknown): string =>
  Array.isArray(v)
    ? `[${v.map(stable).join(',')}]`
    : v && typeof v === 'object'
      ? `{${Object.keys(v)
          .sort()
          .map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`)
          .join(',')}}`
      : JSON.stringify(v);

const visible = (d: LocalDiagram, user: User) => !d.deleted && inScope(user.scope, locationOf(d).path);

/** Load, check scope and rules, change, save — like one API transaction. */
async function command(id: string, fn: (d: LocalDiagram, user: User, store: Store) => void): Promise<DiagramRecord> {
  const store = loadStore();
  const user = currentUser();
  const d = store.diagrams.find((x) => x.id === id);
  if (!d || !visible(d, user)) throw fail('not_found', 'Diagram not found.');
  fn(d, user, store);
  d.updatedAt = now();
  write(KEY, store);
  return toRecord(d);
}

function assertNoPending(d: LocalDiagram) {
  const cr = pendingOf(d);
  if (cr) throw fail('pending_change', `${changeLabel(cr.number)} is waiting for review. Editing is blocked until then.`);
}
function assertLockFree(d: LocalDiagram, user: User) {
  if (d.lock && d.lock.userId !== user.id && !lockExpired(d.lock.expiresAt, 0)) {
    throw fail('locked', 'Someone else is editing this diagram.');
  }
}
function assertLockHolder(d: LocalDiagram, user: User) {
  if (d.lock?.userId !== user.id) throw fail('not_lock_holder', 'You are not editing this diagram anymore.');
}
function requireEdit(d: LocalDiagram, user: User) {
  if (!can(user, 'edit', locationOf(d).path)) throw fail('forbidden', 'Only editors can change diagrams.');
}
function requireAdmin(d: LocalDiagram, user: User) {
  if (!can(user, 'admin', locationOf(d).path)) throw fail('forbidden', 'Only admins can do this.');
}
function requireReviewable(d: LocalDiagram, user: User): LocalChange {
  const cr = pendingOf(d);
  if (!cr) throw fail('conflict', 'There is no change waiting for review.');
  const r = reviewRights(user, { submittedBy: cr.submittedBy, stage: 'review' }, locationOf(d).path, 1);
  if (!r.canApprove) throw fail('forbidden', r.reason ?? 'You cannot review this change.');
  return cr;
}

export const localRepo: DiagramRepository = {
  kind: 'local',

  async list() {
    const user = currentUser();
    return loadStore()
      .diagrams.filter((d) => visible(d, user))
      .map((d) => {
        const { liveDoc: _l, versions: _v, draft: _d, ...summary } = toRecord(d);
        return summary;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  },

  async get(id) {
    const d = loadStore().diagrams.find((x) => x.id === id);
    return d && visible(d, currentUser()) ? toRecord(d) : null;
  },

  async versionDoc(id, version) {
    const d = loadStore().diagrams.find((x) => x.id === id);
    const v = d && visible(d, currentUser()) ? d.versions.find((x) => x.version === version) : undefined;
    if (!v) throw fail('not_found', `Version ${version} not found.`);
    return structuredClone(v.doc);
  },

  async create(body) {
    const user = currentUser();
    const loc =
      (body.locationId && DEMO_LOCATIONS.find((l) => l.id === body.locationId)) ||
      (body.location && demoLocationByName(body.location)) ||
      DEMO_LOCATIONS.find((l) => can(user, 'edit', l.path));
    if (!loc) throw fail('forbidden', 'Only editors can create diagrams.');
    if (!can(user, 'edit', loc.path)) throw fail('forbidden', `You cannot create diagrams in ${loc.name}.`);
    const store = loadStore();
    const t = now();
    const d: LocalDiagram = {
      id: newId(),
      name: body.name,
      folder: body.folder ?? 'My diagrams',
      location: loc.name,
      ownerId: user.id,
      liveVersion: 0,
      versions: [],
      draft: { doc: body.doc ?? { schemaVersion: 1, shapes: [], connectors: [] }, assetEdits: {}, authorId: user.id, updatedAt: t, baseVersion: 0 },
      lock: lockFor(user.id),
      changes: [],
      updatedAt: t,
    };
    store.diagrams.push(d);
    write(KEY, store);
    return toRecord(d);
  },

  startEdit: (id) =>
    command(id, (d, user) => {
      requireEdit(d, user);
      assertNoPending(d);
      assertLockFree(d, user);
      if (!d.draft || d.draft.authorId !== user.id) {
        d.draft = { doc: structuredClone(liveOf(d)), assetEdits: {}, authorId: user.id, updatedAt: now(), baseVersion: d.liveVersion };
      }
      d.lock = lockFor(user.id);
    }),

  async saveDraft(id, body) {
    let updatedAt = '';
    await command(id, (d, user) => {
      assertLockHolder(d, user);
      if (!d.draft) throw fail('conflict', 'There is no draft to save. Reload the page.');
      updatedAt = now();
      d.draft = { ...d.draft, doc: body.doc, assetEdits: body.assetEdits, updatedAt };
      if (d.lock) d.lock = lockFor(user.id, d.lock.since);
    });
    return { updatedAt };
  },

  discardDraft: (id) =>
    command(id, (d, user) => {
      assertLockHolder(d, user);
      d.draft = null;
      d.lock = null;
    }),

  submit: (id, note) =>
    command(id, (d, user, store) => {
      assertLockHolder(d, user);
      if (!d.draft) throw fail('conflict', 'There is no draft. Reload the page.');
      const errors = validateDoc(d.draft.doc).filter((i) => i.level === 'error');
      if (errors.length) throw fail('invalid_doc', `Fix the problems first: ${errors[0].message}`);
      const ids = new Set(store.diagrams.filter((x) => !x.deleted).map((x) => x.id));
      if (linkTargets(d.draft.doc).some((t) => t === d.id || !ids.has(t))) {
        throw fail('invalid_doc', 'A diagram link points to a diagram that no longer exists (or to this diagram). Fix the link.');
      }
      const assets = loadAssets();
      const outside = Object.keys(d.draft.assetEdits).filter((a) => {
        const loc = demoLocationByName(assets.find((x) => x.id === a)?.location ?? '');
        return loc && !inScope(user.scope, loc.path);
      });
      if (outside.length) throw fail('forbidden', `You can change attributes only of assets in your locations: ${outside.join(', ')}.`);
      if (stable(liveOf(d)) === stable(d.draft.doc) && !Object.keys(d.draft.assetEdits).length) {
        throw fail('no_changes', 'There are no changes to submit.');
      }
      assertNoPending(d);
      d.changes.push({
        id: newId(),
        number: store.nextChange++,
        status: 'pending',
        baseVersion: d.draft.baseVersion,
        doc: structuredClone(d.draft.doc),
        assetEdits: structuredClone(d.draft.assetEdits),
        note,
        submittedBy: user.id,
        submittedAt: now(),
      });
      d.lock = null;
    }),

  withdraw: (id) =>
    command(id, (d, user) => {
      const cr = pendingOf(d);
      if (!cr) throw fail('conflict', 'There is no change waiting for review.');
      if (cr.submittedBy !== user.id) throw fail('forbidden', 'Only the author can withdraw this change.');
      if (d.lock && d.lock.userId !== user.id) throw fail('locked', 'Someone else holds the lock.');
      cr.status = 'withdrawn';
      d.lock = lockFor(user.id);
    }),

  approve: (id) =>
    command(id, (d, user) => {
      const cr = requireReviewable(d, user);
      if (cr.baseVersion !== d.liveVersion) {
        throw fail('conflict', 'The live version changed after this was submitted. Return it to the author.');
      }
      const version = d.liveVersion + 1;
      d.versions.push({ version, doc: cr.doc, approvedAt: now(), approvedBy: user.id, note: cr.note, assetEdits: cr.assetEdits });
      write(
        ASSETS_KEY,
        loadAssets().map((a) => applyAssetEdits(a, cr.assetEdits)),
      );
      d.liveVersion = version;
      cr.status = 'approved';
      cr.reviewedBy = user.id;
      d.draft = null;
      d.lock = null;
    }),

  returnChange: (id, comment) =>
    command(id, (d, user) => {
      const cr = requireReviewable(d, user);
      cr.status = 'returned';
      cr.reviewComment = comment;
      cr.reviewedBy = user.id;
      d.lock = lockFor(cr.submittedBy);
    }),

  restore: (id, version) =>
    command(id, (d, user) => {
      requireEdit(d, user);
      assertNoPending(d);
      assertLockFree(d, user);
      const v = d.versions.find((x) => x.version === version);
      if (!v) throw fail('not_found', `Version ${version} not found.`);
      const assetEdits = d.draft?.authorId === user.id ? d.draft.assetEdits : {};
      d.draft = { doc: structuredClone(v.doc), assetEdits, authorId: user.id, updatedAt: now(), baseVersion: d.liveVersion };
      d.lock = lockFor(user.id);
    }),

  async restoreCheck(id, version) {
    const store = loadStore();
    const d = store.diagrams.find((x) => x.id === id);
    const v = d && visible(d, currentUser()) ? d.versions.find((x) => x.version === version) : undefined;
    if (!d || !v) throw fail('not_found', `Version ${version} not found.`);
    const assetIds = new Set(loadAssets().map((a) => a.id));
    const diagramIds = new Set(store.diagrams.filter((x) => !x.deleted).map((x) => x.id));
    return {
      version,
      laterAssetEdits: d.versions
        .filter((x) => x.version > version)
        .flatMap((x) => Object.entries(x.assetEdits ?? {}).map(([assetId, attrs]) => ({ version: x.version, assetId, attrs }))),
      missingAssets: [...new Set(v.doc.shapes.flatMap((s) => (s.assetId && !assetIds.has(s.assetId) ? [s.assetId] : [])))],
      missingLinks: linkTargets(v.doc).filter((t) => !diagramIds.has(t)),
    };
  },

  async refs(ids) {
    const user = currentUser();
    const store = loadStore();
    return [...new Set(ids)].map((id) => {
      const d = store.diagrams.find((x) => x.id === id && !x.deleted);
      return d
        ? { id, name: d.name, location: locationOf(d).name, accessible: visible(d, user) }
        : { id, name: null, location: null, accessible: false };
    });
  },

  async links(id) {
    const store = loadStore();
    const d = store.diagrams.find((x) => x.id === id);
    if (!d || !visible(d, currentUser())) throw fail('not_found', 'Diagram not found.');
    const incoming = store.diagrams.filter((x) => !x.deleted && linkTargets(liveOf(x)).includes(id)).map((x) => x.id);
    return { outgoing: await this.refs(linkTargets(liveOf(d))), incoming: await this.refs(incoming) };
  },

  forceUnlock: (id) =>
    command(id, (d, user) => {
      requireAdmin(d, user);
      if (!d.lock) throw fail('conflict', 'Nobody is editing this diagram.');
      d.lock = null;
    }),

  move: (id, locationId) =>
    command(id, (d, user) => {
      requireAdmin(d, user);
      assertNoPending(d);
      const to = DEMO_LOCATIONS.find((l) => l.id === locationId);
      if (!to || !inScope(user.scope, to.path)) throw fail('not_found', 'Location not found.');
      d.location = to.name;
    }),

  async remove(id, force) {
    const store = loadStore();
    const user = currentUser();
    const d = store.diagrams.find((x) => x.id === id);
    if (!d || !visible(d, user)) throw fail('not_found', 'Diagram not found.');
    requireAdmin(d, user);
    assertNoPending(d);
    const incoming = store.diagrams.filter((x) => !x.deleted && x.id !== id && linkTargets(liveOf(x)).includes(id));
    if (incoming.length && !force) {
      throw fail('conflict', `${incoming.length} diagram(s) link here (${incoming.map((x) => x.name).join(', ')}). Remove those links first.`);
    }
    d.deleted = true;
    d.lock = null;
    write(KEY, store);
  },

  async locations(): Promise<LocationInfo[]> {
    const user = currentUser();
    const store = loadStore();
    const up = new Set(user.scope.flatMap(pathIds));
    return DEMO_LOCATIONS.filter((l) => inScope(user.scope, l.path) || up.has(l.id)).map((l) => {
      const mine = inScope(user.scope, l.path);
      return {
        ...l,
        inScope: mine,
        diagramCount: mine ? store.diagrams.filter((d) => !d.deleted && d.location === l.name).length : 0,
        assetCount: mine ? loadAssets().filter((a) => a.location === l.name).length : 0,
        childCount: DEMO_LOCATIONS.filter((c) => c.parentId === l.id).length,
      };
    });
  },

  async assets(include = []) {
    const user = currentUser();
    const all = loadAssets();
    const pathOf = (a: Asset) => demoLocationByName(a.location)?.path ?? '';
    const mine = all.filter((a) => inScope(user.scope, pathOf(a)));
    const extra = all
      .filter((a) => include.includes(a.id) && !mine.includes(a))
      .map((a): Asset => ({ id: a.id, name: a.name, type: a.type, location: a.location, dataClasses: [], attrs: {}, restricted: true }));
    return [...mine, ...extra];
  },

  async saveAssets(assets) {
    write(ASSETS_KEY, assets);
  },

  async resetDemo() {
    write(KEY, seed());
    write(ASSETS_KEY, SAMPLE_ASSETS);
    for (const k of OLD_KEYS) window.localStorage.removeItem(k);
  },
};
