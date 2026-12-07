import { Inject, Injectable } from '@nestjs/common';
import { alias } from 'drizzle-orm/pg-core';
import { and, desc, eq, isNull } from 'drizzle-orm';

import {
  coverActive,
  coversAll,
  hasPermission,
  inScope,
  isUnder,
  type CreateDelegationBody,
  type DelegationInfo,
} from '@adp/diagram-model';

import { audit } from '../access/audit';
import { PrincipalService } from '../auth/principal.service';
import { apiError } from '../common/api-error';
import { DB, type Db } from '../db/db.tokens';
import { delegations, users } from '../db/schema';

import type { AuthUser } from '../auth/current-user';

const fromU = alias(users, 'from_u');
const toU = alias(users, 'to_u');

/**
 * Leave cover. A reviewer/approver on leave hands their review rights to a colleague for a period.
 * The cover acts under their own name; audit rows record "on behalf of". The cover must already
 * have access to at least one of the same locations (they act only where both have scope).
 */
@Injectable()
export class DelegationsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly principals: PrincipalService,
  ) {}

  /** Mine (from or to me); admins also see cover for people in their locations. */
  async list(user: AuthUser): Promise<DelegationInfo[]> {
    const rows = await this.db
      .select({ d: delegations, fromName: fromU.name, toName: toU.name })
      .from(delegations)
      .innerJoin(fromU, eq(fromU.id, delegations.fromUserId))
      .innerJoin(toU, eq(toU.id, delegations.toUserId))
      .orderBy(desc(delegations.startsAt))
      .limit(500);
    const isAdmin = hasPermission(user.role, 'admin');
    const grants = isAdmin ? await this.principals.grantsOf([...new Set(rows.map((r) => r.d.fromUserId))]) : new Map();
    return rows
      .filter(
        (r) =>
          r.d.fromUserId === user.id ||
          r.d.toUserId === user.id ||
          (isAdmin && (grants.get(r.d.fromUserId) ?? []).some((g: { path: string }) => inScope(user.scope, g.path))),
      )
      .map((r) => ({
        id: r.d.id,
        fromUserId: r.d.fromUserId,
        fromName: r.fromName,
        toUserId: r.d.toUserId,
        toName: r.toName,
        startsAt: r.d.startsAt.toISOString(),
        endsAt: r.d.endsAt.toISOString(),
        reason: r.d.reason,
        revoked: !!r.d.revokedAt,
        active: !r.d.revokedAt && coverActive({ startsAt: r.d.startsAt.toISOString(), endsAt: r.d.endsAt.toISOString() }),
      }));
  }

  async create(body: CreateDelegationBody, user: AuthUser): Promise<DelegationInfo[]> {
    const fromId = body.fromUserId ?? user.id;
    const from = await this.principals.load(fromId);
    const to = await this.principals.load(body.toUserId);
    if (!from || !to) throw apiError('not_found', 'User not found.');
    if (fromId !== user.id) {
      if (!hasPermission(user.role, 'admin') || !coversAll(user.scope, from.scope)) {
        throw apiError('forbidden', 'Only an admin of all their locations can set up cover for someone else.');
      }
    }
    if (from.id === to.id) throw apiError('invalid_request', 'Choose someone else as cover.');
    if (!hasPermission(from.role, 'review')) {
      throw apiError('invalid_request', `${from.name} has no review rights to hand over.`);
    }
    const overlap = from.scope.some((a) => to.scope.some((b) => isUnder(a, b) || isUnder(b, a)));
    if (!overlap) throw apiError('invalid_request', `${to.name} has no access to any of ${from.name}'s locations.`);
    if (new Date(body.endsAt) <= new Date()) throw apiError('invalid_request', 'The cover period has already ended.');
    await this.db.transaction(async (tx) => {
      const [d] = await tx
        .insert(delegations)
        .values({
          fromUserId: from.id,
          toUserId: to.id,
          startsAt: new Date(body.startsAt),
          endsAt: new Date(body.endsAt),
          reason: body.reason,
          createdBy: user.id,
        })
        .returning({ id: delegations.id });
      await audit(tx, {
        actorId: user.id,
        action: 'delegation.create',
        entityType: 'delegation',
        entityId: d.id,
        locationId: from.grants[0]?.locationId,
        details: { from: from.name, to: to.name, startsAt: body.startsAt, endsAt: body.endsAt },
      });
    });
    return this.list(user);
  }

  async revoke(id: string, user: AuthUser): Promise<DelegationInfo[]> {
    const [d] = await this.db
      .select()
      .from(delegations)
      .where(and(eq(delegations.id, id), isNull(delegations.revokedAt)));
    if (!d) throw apiError('not_found', 'Cover not found.');
    const own = d.fromUserId === user.id || d.toUserId === user.id || d.createdBy === user.id;
    if (!own) {
      const from = await this.principals.load(d.fromUserId);
      if (!hasPermission(user.role, 'admin') || !from || !coversAll(user.scope, from.scope)) {
        throw apiError('forbidden', 'You cannot end this cover.');
      }
    }
    await this.db.transaction(async (tx) => {
      await tx.update(delegations).set({ revokedAt: new Date() }).where(eq(delegations.id, id));
      await audit(tx, { actorId: user.id, action: 'delegation.revoke', entityType: 'delegation', entityId: id });
    });
    return this.list(user);
  }
}


