import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gt, inArray, isNull, lte } from 'drizzle-orm';

import type { CoverGrant, GrantInfo, UserRole } from '@adp/diagram-model';

import { DB, type Db } from '../db/db.tokens';
import { delegations, locations, userLocations, users } from '../db/schema';

import type { AuthUser } from './current-user';

/** Loads a user with grants and active leave cover. Disabled users load as null. */
@Injectable()
export class PrincipalService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async load(id: string, now = new Date()): Promise<AuthUser | null> {
    const [u] = await this.db
      .select({ id: users.id, name: users.name, email: users.email, role: users.role })
      .from(users)
      .where(and(eq(users.id, id), isNull(users.disabledAt)));
    if (!u) return null;

    const grants = (await this.grantsOf([u.id])).get(u.id) ?? [];
    const cover = await this.db
      .select({
        fromId: delegations.fromUserId,
        role: users.role,
        startsAt: delegations.startsAt,
        endsAt: delegations.endsAt,
      })
      .from(delegations)
      .innerJoin(users, eq(users.id, delegations.fromUserId))
      .where(
        and(
          eq(delegations.toUserId, u.id),
          isNull(delegations.revokedAt),
          isNull(users.disabledAt),
          lte(delegations.startsAt, now),
          gt(delegations.endsAt, now),
        ),
      );
    const fromGrants = await this.grantsOf(cover.map((c) => c.fromId));
    const covers: CoverGrant[] = cover.map((c) => ({
      from: { id: c.fromId, role: c.role as UserRole, scope: (fromGrants.get(c.fromId) ?? []).map((g) => g.path) },
      startsAt: c.startsAt.toISOString(),
      endsAt: c.endsAt.toISOString(),
    }));

    return { ...u, role: u.role as UserRole, grants, scope: grants.map((g) => g.path), covers };
  }

  /** Grants (location id, name, path) per user. Deleted locations are ignored. */
  async grantsOf(userIds: string[]): Promise<Map<string, GrantInfo[]>> {
    const out = new Map<string, GrantInfo[]>();
    if (!userIds.length) return out;
    const rows = await this.db
      .select({ userId: userLocations.userId, locationId: locations.id, name: locations.name, path: locations.path })
      .from(userLocations)
      .innerJoin(locations, eq(locations.id, userLocations.locationId))
      .where(and(inArray(userLocations.userId, userIds), isNull(locations.deletedAt)));
    for (const r of rows) {
      out.set(r.userId, [...(out.get(r.userId) ?? []), { locationId: r.locationId, name: r.name, path: r.path }]);
    }
    return out;
  }
}
