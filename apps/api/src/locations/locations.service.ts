import { Inject, Injectable } from '@nestjs/common';
import { and, count, eq, inArray, isNull, like, sql } from 'drizzle-orm';

import {
  can,
  childPath,
  inScope,
  isUnder,
  newId,
  pathIds,
  type CreateLocationBody,
  type LocationInfo,
  type UpdateLocationBody,
} from '@adp/diagram-model';

import { audit } from '../access/audit';
import { apiError, pgCode } from '../common/api-error';
import { DB, type Db } from '../db/db.tokens';
import { assets, diagrams, locations, userLocations, users } from '../db/schema';

import type { AuthUser } from '../auth/current-user';

type Loc = typeof locations.$inferSelect;

/**
 * The location tree. Everyone sees their own subtrees plus the ancestors above them (names only,
 * for breadcrumbs). Admins change the part of the tree inside their scope.
 */
@Injectable()
export class LocationsService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async list(user: AuthUser): Promise<LocationInfo[]> {
    const all = await this.db.select().from(locations).where(isNull(locations.deletedAt));
    const ancestorIds = new Set(user.scope.flatMap(pathIds));
    const visible = all.filter((l) => inScope(user.scope, l.path) || ancestorIds.has(l.id));
    if (!visible.length) return [];
    const ids = visible.map((l) => l.id);
    const dCount = await this.db
      .select({ id: diagrams.locationId, n: count() })
      .from(diagrams)
      .where(and(inArray(diagrams.locationId, ids), isNull(diagrams.deletedAt)))
      .groupBy(diagrams.locationId);
    const aCount = await this.db
      .select({ id: assets.locationId, n: count() })
      .from(assets)
      .where(and(inArray(assets.locationId, ids), isNull(assets.deletedAt)))
      .groupBy(assets.locationId);
    const dn = new Map(dCount.map((r) => [r.id, r.n]));
    const an = new Map(aCount.map((r) => [r.id, r.n]));
    return visible.map((l) => {
      const mine = inScope(user.scope, l.path);
      return {
        id: l.id,
        name: l.name,
        parentId: l.parentId,
        path: l.path,
        inScope: mine,
        diagramCount: mine ? (dn.get(l.id) ?? 0) : 0,
        assetCount: mine ? (an.get(l.id) ?? 0) : 0,
        childCount: all.filter((c) => c.parentId === l.id).length,
      };
    });
  }

  async create(body: CreateLocationBody, user: AuthUser): Promise<LocationInfo[]> {
    const parent = await this.find(body.parentId);
    this.requireAdmin(user, parent);
    const id = newId();
    try {
      await this.db.transaction(async (tx) => {
        await tx.insert(locations).values({ id, name: body.name, parentId: parent.id, path: childPath(parent.path, id) });
        await audit(tx, {
          actorId: user.id,
          action: 'location.create',
          entityType: 'location',
          entityId: id,
          locationId: id,
          details: { name: body.name, parent: parent.name },
        });
      });
    } catch (e) {
      throw this.nameTaken(e, body.name);
    }
    return this.list(user);
  }

  /** Users who would gain or lose access if `id` moved under `parentId`. */
  async movePreview(id: string, parentId: string, user: AuthUser) {
    const node = await this.find(id);
    const parent = await this.find(parentId);
    this.checkMove(user, node, parent);
    const oldUp = pathIds(node.path).slice(0, -1);
    const newUp = pathIds(parent.path);
    const holders = async (locIds: string[]) =>
      locIds.length
        ? (
            await this.db
              .selectDistinct({ name: users.name })
              .from(userLocations)
              .innerJoin(users, eq(users.id, userLocations.userId))
              .where(and(inArray(userLocations.locationId, locIds), isNull(users.disabledAt)))
          ).map((r) => r.name)
        : [];
    const losing = await holders(oldUp.filter((x) => !newUp.includes(x)));
    const gaining = await holders(newUp.filter((x) => !oldUp.includes(x)));
    return { losing: losing.filter((n) => !gaining.includes(n)).sort(), gaining: gaining.filter((n) => !losing.includes(n)).sort() };
  }

  async update(id: string, body: UpdateLocationBody, user: AuthUser): Promise<LocationInfo[]> {
    const node = await this.find(id);
    this.requireAdmin(user, node);
    try {
      await this.db.transaction(async (tx) => {
        if (body.name && body.name !== node.name) {
          await tx.update(locations).set({ name: body.name }).where(eq(locations.id, id));
          await audit(tx, {
            actorId: user.id,
            action: 'location.rename',
            entityType: 'location',
            entityId: id,
            locationId: id,
            details: { from: node.name, to: body.name },
          });
        }
        if (body.parentId && body.parentId !== node.parentId) {
          const parent = await this.find(body.parentId);
          this.checkMove(user, node, parent);
          const newPath = childPath(parent.path, node.id);
          // rewrite the whole subtree's paths in one statement
          await tx
            .update(locations)
            .set({
              parentId: sql`case when ${locations.id} = ${id} then ${parent.id}::uuid else ${locations.parentId} end`,
              path: sql`${newPath} || substr(${locations.path}, ${node.path.length + 1})`,
            })
            .where(like(locations.path, `${node.path}%`));
          await audit(tx, {
            actorId: user.id,
            action: 'location.move',
            entityType: 'location',
            entityId: id,
            locationId: id,
            details: { name: body.name ?? node.name, to: parent.name },
          });
        }
      });
    } catch (e) {
      throw this.nameTaken(e, body.name ?? node.name);
    }
    return this.list(user);
  }

  /** Soft delete. Only an empty leaf: no children, diagrams or assets. Its grants are removed. */
  async remove(id: string, user: AuthUser): Promise<LocationInfo[]> {
    const node = await this.find(id);
    this.requireAdmin(user, node);
    if (!node.parentId) throw apiError('conflict', 'The top location (organization) cannot be deleted.');
    const [kids] = await this.db
      .select({ n: count() })
      .from(locations)
      .where(and(eq(locations.parentId, id), isNull(locations.deletedAt)));
    const [ds] = await this.db
      .select({ n: count() })
      .from(diagrams)
      .where(and(eq(diagrams.locationId, id), isNull(diagrams.deletedAt)));
    const [as] = await this.db
      .select({ n: count() })
      .from(assets)
      .where(and(eq(assets.locationId, id), isNull(assets.deletedAt)));
    const parts = [
      kids.n && `${kids.n} sub-location${kids.n === 1 ? '' : 's'}`,
      ds.n && `${ds.n} diagram${ds.n === 1 ? '' : 's'}`,
      as.n && `${as.n} asset${as.n === 1 ? '' : 's'}`,
    ].filter(Boolean);
    if (parts.length) throw apiError('conflict', `${node.name} still has ${parts.join(', ')}. Move or delete them first.`);
    await this.db.transaction(async (tx) => {
      const removed = await tx.delete(userLocations).where(eq(userLocations.locationId, id)).returning();
      await tx.update(locations).set({ deletedAt: new Date() }).where(eq(locations.id, id));
      await audit(tx, {
        actorId: user.id,
        action: 'location.delete',
        entityType: 'location',
        entityId: id,
        locationId: id,
        details: { name: node.name, grantsRemoved: removed.length },
      });
    });
    return this.list(user);
  }

  private async find(id: string): Promise<Loc> {
    const [l] = await this.db.select().from(locations).where(and(eq(locations.id, id), isNull(locations.deletedAt)));
    if (!l) throw apiError('not_found', 'Location not found.');
    return l;
  }

  private requireAdmin(user: AuthUser, l: Loc) {
    if (!inScope(user.scope, l.path)) throw apiError('not_found', 'Location not found.');
    if (!can(user, 'admin', l.path)) throw apiError('forbidden', 'Only admins can change locations.');
  }

  private checkMove(user: AuthUser, node: Loc, parent: Loc) {
    this.requireAdmin(user, node);
    this.requireAdmin(user, parent);
    if (!node.parentId) throw apiError('conflict', 'The top location (organization) cannot be moved.');
    if (isUnder(parent.path, node.path)) throw apiError('conflict', 'A location cannot move inside itself.');
  }

  private nameTaken(e: unknown, name: string) {
    if (pgCode(e) === '23505') return apiError('conflict', `There is already a location called "${name}" there.`);
    return e;
  }
}
