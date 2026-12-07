import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';

import {
  can,
  changeLabel,
  emptyDoc,
  hasRootScope,
  inScope,
  linkTargets,
  newId,
  reviewRightsWithCover,
  validateDoc,
  type CreateDiagramBody,
  type DiagramDoc,
  type DiagramRecord,
  type SaveDraftBody,
} from '@adp/diagram-model';

import { audit, type Tx } from '../access/audit';
import { apiError, pgCode } from '../common/api-error';
import { ENV, type Env } from '../config/env';
import { DB, type Db } from '../db/db.tokens';
import {
  assets,
  changeRequests,
  diagramDrafts,
  diagramLinks,
  diagrams,
  diagramVersions,
  locations,
  userLocations,
  users,
} from '../db/schema';

import { DiagramNotifyService } from './diagram-notify.service';
import { DiagramsQuery, type CrRow, type DiagramRow, type LocRow } from './diagrams.query';

import type { AuthUser } from '../auth/current-user';

type DraftRow = typeof diagramDrafts.$inferSelect;
type After = (() => Promise<void> | void) | void;

/** jsonb reorders object keys, so compare documents with sorted keys. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(o[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v);
}

/**
 * Diagram workflow commands. Every command:
 *  1. locks the diagram row (`SELECT … FOR UPDATE`), so two commands on one diagram run one after the other;
 *  2. checks scope (404 outside it), role and workflow rules against fresh data, with the shared policy;
 *  3. writes its changes and one audit row in the same transaction;
 *  4. after commit, sends notifications.
 * The browser never decides the outcome; it only shows what this returns.
 */
@Injectable()
export class DiagramsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENV) private readonly env: Env,
    private readonly q: DiagramsQuery,
    private readonly notify: DiagramNotifyService,
  ) {}

  // ============================================================ create

  async create(body: CreateDiagramBody, user: AuthUser): Promise<DiagramRecord> {
    const id = newId();
    await this.db.transaction(async (tx) => {
      const loc = await this.locationForCreate(tx, body, user);
      await tx.insert(diagrams).values({
        id,
        name: body.name,
        folder: body.folder ?? 'My diagrams',
        locationId: loc.id,
        ownerId: user.id,
        lockedBy: user.id,
        lockedAt: new Date(),
        lockSeenAt: new Date(),
      });
      await tx.insert(diagramDrafts).values({
        diagramId: id,
        doc: body.doc ?? emptyDoc(),
        assetEdits: {},
        baseVersion: 0,
        authorId: user.id,
      });
      await this.audit(tx, user, 'diagram.create', id, loc.id, { name: body.name, imported: !!body.doc });
    });
    return this.q.get(id, user);
  }

  private async locationForCreate(tx: Tx, body: CreateDiagramBody, user: AuthUser): Promise<LocRow> {
    const cols = { id: locations.id, name: locations.name, path: locations.path };
    let loc: LocRow | undefined;
    if (body.locationId) {
      [loc] = await tx.select(cols).from(locations).where(and(eq(locations.id, body.locationId), isNull(locations.deletedAt)));
    } else if (body.location) {
      const named = await tx
        .select(cols)
        .from(locations)
        .where(and(eq(sql`lower(${locations.name})`, body.location.toLowerCase()), isNull(locations.deletedAt)));
      loc = named.find((l) => inScope(user.scope, l.path)) ?? named[0];
    } else {
      // default: the user's first grant (alphabetical) — the UI normally sends a locationId
      loc = [...user.grants]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((g) => ({ id: g.locationId, name: g.name, path: g.path }))[0];
    }
    if (!loc) throw apiError('invalid_request', 'Choose a location for the diagram.');
    if (!can(user, 'edit', loc.path)) {
      throw apiError('forbidden', `You cannot create diagrams in ${loc.name}. Choose one of your locations.`);
    }
    return loc;
  }

  // ============================================================ editing

  /** Take the edit lock. Keeps my own draft; otherwise starts a draft from the live version. */
  startEdit(id: string, user: AuthUser) {
    return this.command(id, user, async (tx, d, loc) => {
      this.requireEdit(user, loc);
      await this.assertNoPending(tx, id);
      const [draft] = await tx.select().from(diagramDrafts).where(eq(diagramDrafts.diagramId, id));
      await this.takeLock(tx, d, loc, user, draft);
      if (!draft || draft.authorId !== user.id) {
        const doc = d.liveVersion > 0 ? await this.q.versionDoc(id, d.liveVersion, tx) : emptyDoc();
        await this.putDraft(tx, id, { doc, assetEdits: {}, baseVersion: d.liveVersion, authorId: user.id });
      }
      await this.audit(tx, user, 'diagram.lock', id, loc.id);
    });
  }

  /** Autosave. Only the lock holder. Keeps the lock alive. No audit row: it would log every keystroke. */
  async saveDraft(id: string, body: SaveDraftBody, user: AuthUser): Promise<{ updatedAt: string }> {
    let updatedAt = '';
    await this.db.transaction(async (tx) => {
      const { d } = await this.q.visible(id, user, tx, true);
      this.assertLockHolder(d, user);
      const [row] = await tx
        .update(diagramDrafts)
        .set({ doc: body.doc, assetEdits: body.assetEdits })
        .where(eq(diagramDrafts.diagramId, id))
        .returning({ updatedAt: diagramDrafts.updatedAt });
      if (!row) throw apiError('conflict', 'There is no draft to save. Reload the page.');
      await tx.update(diagrams).set({ lockSeenAt: new Date() }).where(eq(diagrams.id, id));
      updatedAt = row.updatedAt.toISOString();
    });
    return { updatedAt };
  }

  discardDraft(id: string, user: AuthUser) {
    return this.command(id, user, async (tx, d, loc) => {
      this.assertLockHolder(d, user);
      await tx.delete(diagramDrafts).where(eq(diagramDrafts.diagramId, id));
      await this.setLock(tx, id, null);
      await this.audit(tx, user, 'diagram.discard_draft', id, loc.id);
    });
  }

  /** Copy an old version into a draft. It goes live only after approval (rollback moves forward). */
  restore(id: string, version: number, user: AuthUser) {
    return this.command(id, user, async (tx, d, loc) => {
      this.requireEdit(user, loc);
      await this.assertNoPending(tx, id);
      const doc = await this.q.versionDoc(id, version, tx);
      const [draft] = await tx.select().from(diagramDrafts).where(eq(diagramDrafts.diagramId, id));
      await this.takeLock(tx, d, loc, user, draft);
      const assetEdits = draft?.authorId === user.id ? draft.assetEdits : {};
      await this.putDraft(tx, id, { doc, assetEdits, baseVersion: d.liveVersion, authorId: user.id });
      await this.audit(tx, user, 'diagram.restore', id, loc.id, { version });
    });
  }

  // ============================================================ review workflow

  submit(id: string, note: string, user: AuthUser) {
    return this.command(id, user, async (tx, d, loc) => {
      this.assertLockHolder(d, user);
      const draft = await this.requireDraft(tx, id);
      await this.checkSubmittable(tx, id, draft, user);
      const live = d.liveVersion > 0 ? await this.q.versionDoc(id, d.liveVersion, tx) : emptyDoc();
      if (stable(live) === stable(draft.doc) && !Object.keys(draft.assetEdits).length) {
        throw apiError('no_changes', 'There are no changes to submit.');
      }
      let label = '';
      try {
        const [cr] = await tx
          .insert(changeRequests)
          .values({
            diagramId: id,
            status: 'pending',
            stage: 'review',
            baseVersion: draft.baseVersion,
            doc: draft.doc,
            assetEdits: draft.assetEdits,
            note,
            submittedBy: user.id,
          })
          .returning({ id: changeRequests.id, number: changeRequests.number });
        label = changeLabel(cr.number);
      } catch (e) {
        // the partial unique index allows one pending change per diagram
        if (pgCode(e) === '23505') throw apiError('pending_change', 'A change is already waiting for review.');
        throw e;
      }
      await this.setLock(tx, id, null);
      await this.audit(tx, user, 'change.submit', id, loc.id, { changeRequest: label });
      return () =>
        this.notify.needsReview({
          id,
          path: loc.path,
          label,
          diagram: d.name,
          authorId: user.id,
          authorName: user.name,
          note,
          stage: 'review',
        });
    });
  }

  withdraw(id: string, user: AuthUser) {
    return this.command(id, user, async (tx, d, loc) => {
      const cr = await this.requirePending(tx, id);
      if (cr.submittedBy !== user.id) throw apiError('forbidden', 'Only the author can withdraw this change.');
      if (d.lockedBy && d.lockedBy !== user.id) throw apiError('locked', 'Someone else holds the lock.');
      await tx.update(changeRequests).set({ status: 'withdrawn' }).where(eq(changeRequests.id, cr.id));
      // the author gets the lock back to keep working on the draft
      await this.setLock(tx, id, user.id);
      await this.audit(tx, user, 'change.withdraw', id, loc.id, { changeRequest: changeLabel(cr.number) });
    });
  }

  /**
   * One-step: approve → live. Two-step: the first approval is the review step (stage → "approval"),
   * the second, by a different approver, makes it live. Leave cover acts "on behalf of".
   */
  approve(id: string, user: AuthUser) {
    return this.command(id, user, async (tx, d, loc) => {
      const cr = await this.requirePending(tx, id);
      const rights = this.rights(user, cr, loc);
      if (!rights.canApprove) throw apiError('forbidden', rights.reason ?? 'You cannot approve this change.');
      const label = changeLabel(cr.number);

      if (!rights.final) {
        await tx
          .update(changeRequests)
          .set({ stage: 'approval', reviewedBy: user.id, reviewedAt: new Date(), reviewedOnBehalfOf: rights.onBehalfOf })
          .where(eq(changeRequests.id, cr.id));
        await this.audit(tx, user, 'change.review', id, loc.id, { changeRequest: label }, rights.onBehalfOf);
        return async () => {
          await this.notify.needsReview({
            id,
            path: loc.path,
            label,
            diagram: d.name,
            authorId: cr.submittedBy,
            authorName: (await this.notify.emailOf(cr.submittedBy))?.name ?? 'Someone',
            note: cr.note,
            stage: 'approval',
            reviewedBy: user.id,
          });
          await this.notify.decided({ id, authorId: cr.submittedBy, label, diagram: d.name, byName: user.name, decision: 'reviewed' });
        };
      }

      if (cr.baseVersion !== d.liveVersion) {
        throw apiError('conflict', 'The live version changed after this was submitted. Return it to the author.');
      }
      const version = d.liveVersion + 1;
      await tx.insert(diagramVersions).values({
        diagramId: id,
        version,
        doc: cr.doc,
        assetEdits: cr.assetEdits,
        changeRequestId: cr.id,
        approvedBy: user.id,
        note: cr.note,
      });
      // Asset attribute edits are part of the change: merge them into the inventory now.
      const missing: string[] = [];
      for (const [assetId, attrs] of Object.entries(cr.assetEdits)) {
        const updated = await tx
          .update(assets)
          .set({ attrs: sql`${assets.attrs} || ${JSON.stringify(attrs)}::jsonb` })
          .where(and(eq(assets.id, assetId), isNull(assets.deletedAt)))
          .returning({ id: assets.id });
        if (!updated.length) missing.push(assetId);
      }
      await tx
        .update(diagrams)
        .set({ liveVersion: version, lockedBy: null, lockedAt: null, lockSeenAt: null })
        .where(eq(diagrams.id, id));
      await this.writeLinks(tx, id, cr.doc, version);
      const now = new Date();
      await tx
        .update(changeRequests)
        .set({
          status: 'approved',
          approvedBy: user.id,
          approvedAt: now,
          approvedOnBehalfOf: rights.onBehalfOf,
          // one-step: the approval is also the review
          ...(cr.stage === 'review' && { reviewedBy: user.id, reviewedAt: now, reviewedOnBehalfOf: rights.onBehalfOf }),
        })
        .where(eq(changeRequests.id, cr.id));
      await tx.delete(diagramDrafts).where(eq(diagramDrafts.diagramId, id));
      await this.audit(
        tx,
        user,
        'change.approve',
        id,
        loc.id,
        { changeRequest: label, version, ...(missing.length && { assetsNotFound: missing }) },
        rights.onBehalfOf,
      );
      const author = cr.submittedBy;
      return async () => {
        await this.notify.decided({ id, authorId: author, label, diagram: d.name, byName: user.name, decision: 'approved' });
        // a head-office change to a branch diagram: tell the branch
        const authorUser = await this.authorScopeIsRoot(author);
        if (authorUser && pathDepth(loc.path) > 1) {
          await this.notify.branchChanged({
            id,
            path: loc.path,
            diagram: d.name,
            byName: authorUser,
            version,
            exclude: [author, user.id],
          });
        }
      };
    });
  }

  returnChange(id: string, comment: string, user: AuthUser) {
    return this.command(id, user, async (tx, d, loc) => {
      const cr = await this.requirePending(tx, id);
      const rights = this.rights(user, cr, loc);
      if (!rights.canReturn) throw apiError('forbidden', rights.reason ?? 'You cannot return this change.');
      await tx
        .update(changeRequests)
        .set({
          status: 'returned',
          reviewComment: comment,
          reviewedBy: user.id,
          reviewedAt: new Date(),
          reviewedOnBehalfOf: rights.onBehalfOf,
        })
        .where(eq(changeRequests.id, cr.id));
      // the author gets the draft and the lock back
      await this.setLock(tx, id, cr.submittedBy);
      const label = changeLabel(cr.number);
      await this.audit(tx, user, 'change.return', id, loc.id, { changeRequest: label }, rights.onBehalfOf);
      return () =>
        this.notify.decided({ id, authorId: cr.submittedBy, label, diagram: d.name, byName: user.name, decision: 'returned', comment });
    });
  }

  // ============================================================ admin

  /** Admin: release someone's edit lock. Their draft is kept (they get it back if they edit again first). */
  forceUnlock(id: string, user: AuthUser) {
    return this.command(id, user, async (tx, d, loc) => {
      this.requireAdmin(user, loc);
      if (!d.lockedBy) throw apiError('conflict', 'Nobody is editing this diagram.');
      await this.setLock(tx, id, null);
      await this.audit(tx, user, 'diagram.force_unlock', id, loc.id, { previousHolder: d.lockedBy });
    });
  }

  /** Admin: move a diagram to another location (scope on both). Not while a change is pending. */
  move(id: string, locationId: string, user: AuthUser) {
    return this.command(id, user, async (tx, d, loc) => {
      this.requireAdmin(user, loc);
      await this.assertNoPending(tx, id);
      const [to] = await tx
        .select({ id: locations.id, name: locations.name, path: locations.path })
        .from(locations)
        .where(and(eq(locations.id, locationId), isNull(locations.deletedAt)));
      if (!to || !inScope(user.scope, to.path)) throw apiError('not_found', 'Location not found.');
      if (to.id === loc.id) return;
      await tx.update(diagrams).set({ locationId: to.id }).where(eq(diagrams.id, id));
      await this.audit(tx, user, 'diagram.move', id, to.id, { from: loc.name, to: to.name });
    });
  }

  /** Admin: soft-delete. Blocked while other diagrams link here, unless `force`. */
  async remove(id: string, user: AuthUser, force: boolean): Promise<void> {
    await this.db.transaction(async (tx) => {
      const { d, loc } = await this.q.visible(id, user, tx, true);
      this.requireAdmin(user, loc);
      await this.assertNoPending(tx, id);
      const incoming = await tx
        .select({ name: diagrams.name })
        .from(diagramLinks)
        .innerJoin(diagrams, eq(diagrams.id, diagramLinks.fromDiagramId))
        .where(and(eq(diagramLinks.toDiagramId, id), isNull(diagrams.deletedAt)));
      if (incoming.length && !force) {
        throw apiError(
          'conflict',
          `${incoming.length} diagram${incoming.length === 1 ? ' links' : 's link'} here (${incoming.map((i) => i.name).join(', ')}). Remove those links first.`,
        );
      }
      await tx
        .update(diagrams)
        .set({ deletedAt: new Date(), lockedBy: null, lockedAt: null, lockSeenAt: null })
        .where(eq(diagrams.id, d.id));
      await this.audit(tx, user, 'diagram.delete', id, loc.id, { name: d.name, ...(incoming.length && { brokenLinksFrom: incoming.map((i) => i.name) }) });
    });
  }

  // ============================================================ helpers

  /** Run a command in a transaction with the diagram row locked, then run its after-commit step. */
  private async command(
    id: string,
    user: AuthUser,
    fn: (tx: Tx, d: DiagramRow, loc: LocRow) => Promise<After>,
  ): Promise<DiagramRecord> {
    const after = await this.db.transaction(async (tx) => {
      const { d, loc } = await this.q.visible(id, user, tx, true);
      return fn(tx, d, loc);
    });
    if (after) {
      try {
        await after();
      } catch {
        // notifications never fail a committed command
      }
    }
    return this.q.get(id, user);
  }

  private rights(user: AuthUser, cr: CrRow, loc: LocRow) {
    return reviewRightsWithCover(
      user,
      user.covers,
      { submittedBy: cr.submittedBy, stage: cr.stage, reviewedBy: cr.reviewedBy },
      loc.path,
      this.env.APPROVAL_STEPS,
    );
  }

  private requireEdit(user: AuthUser, loc: LocRow) {
    if (!can(user, 'edit', loc.path)) throw apiError('forbidden', 'Only editors can change diagrams.');
  }

  private requireAdmin(user: AuthUser, loc: LocRow) {
    if (!can(user, 'admin', loc.path)) throw apiError('forbidden', 'Only admins can do this.');
  }

  private lockFree(d: DiagramRow, user: AuthUser) {
    if (!d.lockedBy || d.lockedBy === user.id) return true;
    const exp = this.q.lockExpiresAt(d);
    return !!exp && exp.getTime() < Date.now();
  }

  /**
   * Take the lock. An idle lock (no autosave for LOCK_IDLE_MINUTES) can be taken over; the previous
   * holder's draft is copied into the audit log first, so their work is never lost silently.
   */
  private async takeLock(tx: Tx, d: DiagramRow, loc: LocRow, user: AuthUser, draft: DraftRow | undefined) {
    if (!this.lockFree(d, user)) throw apiError('locked', 'Someone else is editing this diagram.');
    if (d.lockedBy && d.lockedBy !== user.id) {
      await this.audit(tx, user, 'diagram.lock_taken_over', d.id, loc.id, {
        previousHolder: d.lockedBy,
        ...(draft && draft.authorId !== user.id && { previousDraft: { doc: draft.doc, assetEdits: draft.assetEdits } }),
      });
    } else if (draft && draft.authorId !== user.id) {
      // free lock, someone else's leftover draft (force-unlocked or returned): keep a copy in the audit log
      await this.audit(tx, user, 'diagram.draft_replaced', d.id, loc.id, {
        previousAuthor: draft.authorId,
        previousDraft: { doc: draft.doc, assetEdits: draft.assetEdits },
      });
    }
    await this.setLock(tx, d.id, user.id);
  }

  /** Before submit: valid document, no missing assets/links, asset edits only on assets in the author's scope. */
  private async checkSubmittable(tx: Tx, id: string, draft: DraftRow, user: AuthUser) {
    const errors = validateDoc(draft.doc).filter((i) => i.level === 'error');
    if (errors.length) throw apiError('invalid_doc', `Fix the problems first: ${errors[0].message}`);
    const { missingAssets, missingLinks } = await this.q.missing(draft.doc, id, tx);
    if (missingAssets.length) {
      throw apiError('invalid_doc', `These assets no longer exist: ${missingAssets.join(', ')}. Remove or relink them.`);
    }
    if (missingLinks.length) {
      throw apiError('invalid_doc', 'A diagram link points to a diagram that no longer exists (or to this diagram). Fix the link.');
    }
    const edited = Object.keys(draft.assetEdits);
    if (edited.length) {
      const rows = await tx
        .select({ id: assets.id, path: locations.path })
        .from(assets)
        .innerJoin(locations, eq(locations.id, assets.locationId))
        .where(inArray(assets.id, edited));
      const outside = rows.filter((r) => !inScope(user.scope, r.path)).map((r) => r.id);
      if (outside.length) {
        throw apiError('forbidden', `You can change attributes only of assets in your locations: ${outside.join(', ')}.`);
      }
    }
  }

  /** Rebuild the link index from the new live document. */
  private async writeLinks(tx: Tx, id: string, doc: DiagramDoc, version: number) {
    await tx.delete(diagramLinks).where(eq(diagramLinks.fromDiagramId, id));
    const targets = linkTargets(doc).filter((t) => t !== id && /^[0-9a-f-]{36}$/i.test(t));
    if (targets.length) {
      await tx.insert(diagramLinks).values(targets.map((to) => ({ fromDiagramId: id, toDiagramId: to, version })));
    }
  }

  private async authorScopeIsRoot(userId: string): Promise<string | null> {
    const rows = await this.db
      .select({ name: users.name, path: locations.path })
      .from(users)
      .innerJoin(userLocations, eq(userLocations.userId, users.id))
      .innerJoin(locations, eq(locations.id, userLocations.locationId))
      .where(eq(users.id, userId))
      .orderBy(asc(locations.path));
    return rows.length && hasRootScope(rows.map((r) => r.path)) ? rows[0].name : null;
  }

  private async assertNoPending(tx: Tx, id: string) {
    const cr = await this.q.latestChange(id, tx);
    if (cr?.status === 'pending') {
      throw apiError('pending_change', `${changeLabel(cr.number)} is waiting for review. Editing is blocked until then.`);
    }
  }

  private assertLockHolder(d: DiagramRow, user: AuthUser) {
    if (d.lockedBy !== user.id) throw apiError('not_lock_holder', 'You are not editing this diagram anymore.');
  }

  private async requireDraft(tx: Tx, id: string): Promise<DraftRow> {
    const [draft] = await tx.select().from(diagramDrafts).where(eq(diagramDrafts.diagramId, id));
    if (!draft) throw apiError('conflict', 'There is no draft. Reload the page.');
    return draft;
  }

  private async requirePending(tx: Tx, id: string): Promise<CrRow> {
    const cr = await this.q.latestChange(id, tx);
    if (cr?.status !== 'pending') throw apiError('conflict', 'There is no change waiting for review.');
    return cr;
  }

  private async putDraft(
    tx: Tx,
    id: string,
    v: { doc: DiagramDoc; assetEdits: Record<string, Record<string, string>>; baseVersion: number; authorId: string },
  ) {
    await tx
      .insert(diagramDrafts)
      .values({ diagramId: id, ...v })
      .onConflictDoUpdate({ target: diagramDrafts.diagramId, set: { ...v, updatedAt: new Date() } });
  }

  private async setLock(tx: Tx, id: string, userId: string | null) {
    const now = userId ? new Date() : null;
    await tx.update(diagrams).set({ lockedBy: userId, lockedAt: now, lockSeenAt: now }).where(eq(diagrams.id, id));
  }

  private audit(
    tx: Tx,
    user: AuthUser,
    action: string,
    id: string,
    locationId: string,
    details: Record<string, unknown> = {},
    onBehalfOf: string | null = null,
  ) {
    return audit(tx, { actorId: user.id, action, entityType: 'diagram', entityId: id, locationId, details, onBehalfOf });
  }
}

const pathDepth = (path: string) => path.split('/').filter(Boolean).length;
