import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gt, inArray, isNull } from 'drizzle-orm';

import {
  changeLabel,
  emptyDoc,
  inScope,
  linkTargets,
  type ChangeInfo,
  type DiagramDoc,
  type DiagramLinks,
  type DiagramRecord,
  type DiagramRef,
  type DiagramSummary,
  type RestoreCheck,
} from '@adp/diagram-model';

import { inScopeSql } from '../access/scope';
import { apiError } from '../common/api-error';
import { ENV, type Env } from '../config/env';
import { DB, type Db } from '../db/db.tokens';
import { assets, changeRequests, diagramDrafts, diagramLinks, diagrams, diagramVersions, locations } from '../db/schema';

import type { Tx } from '../access/audit';
import type { AuthUser } from '../auth/current-user';

export type DiagramRow = typeof diagrams.$inferSelect;
export type CrRow = typeof changeRequests.$inferSelect;
export type LocRow = { id: string; name: string; path: string };

const iso = (d: Date) => d.toISOString();

/**
 * Reads. Every read takes the user and applies location scope: lists filter in SQL,
 * a single diagram outside scope is "not found" (404), so names of other branches' diagrams don't leak.
 */
@Injectable()
export class DiagramsQuery {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async list(user: AuthUser): Promise<DiagramSummary[]> {
    const rows = await this.db
      .select({
        d: diagrams,
        loc: { id: locations.id, name: locations.name, path: locations.path },
        draftUpdatedAt: diagramDrafts.updatedAt,
      })
      .from(diagrams)
      .innerJoin(locations, eq(locations.id, diagrams.locationId))
      .leftJoin(diagramDrafts, eq(diagramDrafts.diagramId, diagrams.id))
      .where(and(isNull(diagrams.deletedAt), inScopeSql(user.scope, locations.path)))
      .orderBy(asc(diagrams.name));
    if (!rows.length) return [];

    // latest change request per diagram
    const latest = await this.db
      .selectDistinctOn([changeRequests.diagramId])
      .from(changeRequests)
      .where(
        inArray(
          changeRequests.diagramId,
          rows.map((r) => r.d.id),
        ),
      )
      .orderBy(changeRequests.diagramId, desc(changeRequests.submittedAt));
    const crBy = new Map(latest.map((c) => [c.diagramId, c]));

    return rows.map((r) => {
      const updated = r.draftUpdatedAt && r.draftUpdatedAt > r.d.updatedAt ? r.draftUpdatedAt : r.d.updatedAt;
      return { ...this.summary(r.d, r.loc, crBy.get(r.d.id), !!r.draftUpdatedAt), updatedAt: iso(updated) };
    });
  }

  async get(id: string, user: AuthUser, tx: Db | Tx = this.db): Promise<DiagramRecord> {
    const { d, loc } = await this.visible(id, user, tx);
    const versions = await tx
      .select({
        version: diagramVersions.version,
        approvedAt: diagramVersions.approvedAt,
        approvedBy: diagramVersions.approvedBy,
        note: diagramVersions.note,
      })
      .from(diagramVersions)
      .where(eq(diagramVersions.diagramId, id))
      .orderBy(asc(diagramVersions.version));
    const liveDoc = d.liveVersion > 0 ? await this.versionDoc(id, d.liveVersion, tx) : emptyDoc();
    const [draft] = await tx.select().from(diagramDrafts).where(eq(diagramDrafts.diagramId, id));
    const cr = await this.latestChange(id, tx);

    const updated = draft && draft.updatedAt > d.updatedAt ? draft.updatedAt : d.updatedAt;
    return {
      ...this.summary(d, loc, cr, !!draft),
      updatedAt: iso(updated),
      liveDoc,
      versions: versions.map((v) => ({ ...v, approvedAt: iso(v.approvedAt) })),
      draft: draft
        ? { doc: draft.doc, assetEdits: draft.assetEdits, authorId: draft.authorId, updatedAt: iso(draft.updatedAt) }
        : null,
    };
  }

  async versionOf(id: string, version: number, user: AuthUser): Promise<DiagramDoc> {
    await this.visible(id, user);
    return this.versionDoc(id, version);
  }

  async versionDoc(id: string, version: number, tx: Db | Tx = this.db): Promise<DiagramDoc> {
    const [v] = await tx
      .select({ doc: diagramVersions.doc })
      .from(diagramVersions)
      .where(and(eq(diagramVersions.diagramId, id), eq(diagramVersions.version, version)));
    if (!v) throw apiError('not_found', `Version ${version} not found.`);
    return v.doc;
  }

  /** Diagrams that link shapes point to, as this user may see them. Unknown/deleted ids → name null. */
  async refs(ids: string[], user: AuthUser): Promise<DiagramRef[]> {
    const uuids = [...new Set(ids)].filter((i) => /^[0-9a-f-]{36}$/i.test(i)).slice(0, 200);
    if (!uuids.length) return [];
    const rows = await this.db
      .select({ id: diagrams.id, name: diagrams.name, location: locations.name, path: locations.path })
      .from(diagrams)
      .innerJoin(locations, eq(locations.id, diagrams.locationId))
      .where(and(inArray(diagrams.id, uuids), isNull(diagrams.deletedAt)));
    const by = new Map(rows.map((r) => [r.id, r]));
    return uuids.map((id) => {
      const r = by.get(id);
      return r
        ? { id, name: r.name, location: r.location, accessible: inScope(user.scope, r.path) }
        : { id, name: null, location: null, accessible: false };
    });
  }

  /** What the live version links to, and which live diagrams link here. */
  async links(id: string, user: AuthUser): Promise<DiagramLinks> {
    await this.visible(id, user);
    const out = await this.db.select({ id: diagramLinks.toDiagramId }).from(diagramLinks).where(eq(diagramLinks.fromDiagramId, id));
    const inc = await this.db
      .select({ id: diagramLinks.fromDiagramId })
      .from(diagramLinks)
      .innerJoin(diagrams, eq(diagrams.id, diagramLinks.fromDiagramId))
      .where(and(eq(diagramLinks.toDiagramId, id), isNull(diagrams.deletedAt)));
    return {
      outgoing: await this.refs(out.map((r) => r.id), user),
      incoming: await this.refs(inc.map((r) => r.id), user),
    };
  }

  /** What restoring `version` would bring back, and what it would not (asset values, deleted items). */
  async restoreCheck(id: string, version: number, user: AuthUser): Promise<RestoreCheck> {
    await this.visible(id, user);
    const doc = await this.versionDoc(id, version);
    const later = await this.db
      .select({ version: diagramVersions.version, assetEdits: diagramVersions.assetEdits })
      .from(diagramVersions)
      .where(and(eq(diagramVersions.diagramId, id), gt(diagramVersions.version, version)))
      .orderBy(asc(diagramVersions.version));
    const { missingAssets, missingLinks } = await this.missing(doc, id);
    return {
      version,
      laterAssetEdits: later.flatMap((v) =>
        Object.entries(v.assetEdits).map(([assetId, attrs]) => ({ version: v.version, assetId, attrs })),
      ),
      missingAssets,
      missingLinks,
    };
  }

  /** Assets and link targets in a document that no longer exist. */
  async missing(doc: DiagramDoc, selfId: string, tx: Db | Tx = this.db) {
    const assetIds = [...new Set(doc.shapes.flatMap((s) => (s.assetId ? [s.assetId] : [])))];
    const found = assetIds.length
      ? await tx
          .select({ id: assets.id })
          .from(assets)
          .where(and(inArray(assets.id, assetIds), isNull(assets.deletedAt)))
      : [];
    const have = new Set(found.map((a) => a.id));
    const targets = linkTargets(doc).filter((t) => /^[0-9a-f-]{36}$/i.test(t));
    const live = targets.length
      ? await tx
          .select({ id: diagrams.id })
          .from(diagrams)
          .where(and(inArray(diagrams.id, targets), isNull(diagrams.deletedAt)))
      : [];
    const liveIds = new Set(live.map((d) => d.id));
    return {
      missingAssets: assetIds.filter((a) => !have.has(a)),
      missingLinks: linkTargets(doc).filter((t) => t === selfId || !liveIds.has(t)),
    };
  }

  // ------------------------------------------------------------ shared with the commands

  /** The diagram and its location, or 404 when it does not exist or is outside the user's scope. */
  async visible(id: string, user: AuthUser, tx: Db | Tx = this.db, forUpdate = false): Promise<{ d: DiagramRow; loc: LocRow }> {
    const q = tx
      .select({ d: diagrams, loc: { id: locations.id, name: locations.name, path: locations.path } })
      .from(diagrams)
      .innerJoin(locations, eq(locations.id, diagrams.locationId))
      .where(and(eq(diagrams.id, id), isNull(diagrams.deletedAt)));
    const [row] = forUpdate ? await q.for('update', { of: diagrams }) : await q;
    if (!row || !inScope(user.scope, row.loc.path)) throw apiError('not_found', 'Diagram not found.');
    return row;
  }

  async latestChange(id: string, tx: Db | Tx = this.db): Promise<CrRow | undefined> {
    const [cr] = await tx
      .select()
      .from(changeRequests)
      .where(eq(changeRequests.diagramId, id))
      .orderBy(desc(changeRequests.submittedAt))
      .limit(1);
    return cr;
  }

  lockExpiresAt(d: DiagramRow): Date | null {
    const seen = d.lockSeenAt ?? d.lockedAt;
    return seen ? new Date(seen.getTime() + this.env.LOCK_IDLE_MINUTES * 60_000) : null;
  }

  summary(d: DiagramRow, loc: LocRow, cr: CrRow | undefined, hasDraft: boolean): DiagramSummary {
    const expires = this.lockExpiresAt(d);
    return {
      id: d.id,
      name: d.name,
      folder: d.folder,
      location: loc.name,
      locationId: loc.id,
      locationPath: loc.path,
      ownerId: d.ownerId,
      liveVersion: d.liveVersion,
      lock:
        d.lockedBy && d.lockedAt && expires
          ? { userId: d.lockedBy, since: iso(d.lockedAt), expiresAt: iso(expires) }
          : null,
      change: this.activeChange(cr, hasDraft),
      updatedAt: iso(d.updatedAt),
    };
  }

  /** Pending, or returned while the author's draft still exists (they discard it → no active change). */
  private activeChange(cr: CrRow | undefined, hasDraft: boolean): ChangeInfo | null {
    if (!cr) return null;
    if (cr.status !== 'pending' && !(cr.status === 'returned' && hasDraft)) return null;
    return {
      id: cr.id,
      label: changeLabel(cr.number),
      status: cr.status,
      stage: cr.stage,
      steps: this.env.APPROVAL_STEPS,
      submittedBy: cr.submittedBy,
      submittedAt: iso(cr.submittedAt),
      note: cr.note,
      ...(cr.reviewComment != null && { reviewComment: cr.reviewComment }),
      ...(cr.reviewedBy != null && { reviewedBy: cr.reviewedBy }),
      ...(cr.reviewedOnBehalfOf != null && { reviewedOnBehalfOf: cr.reviewedOnBehalfOf }),
    };
  }
}

