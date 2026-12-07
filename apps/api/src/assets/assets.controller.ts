import { Controller, Get, Inject, Query, UseGuards } from '@nestjs/common';
import { and, asc, eq, inArray, isNull, not } from 'drizzle-orm';

import type { Asset } from '@adp/diagram-model';

import { inScopeSql } from '../access/scope';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser, type AuthUser } from '../auth/current-user';
import { DB, type Db } from '../db/db.tokens';
import { assets, locations } from '../db/schema';

/**
 * /api/assets — the inventory in the user's locations (full detail).
 * `?include=ID1,ID2` adds assets from OTHER locations that a diagram uses (shared assets),
 * as restricted cards: id, name, type and location only.
 * Inventory editing and Excel import move here in a later step.
 */
@Controller('assets')
@UseGuards(AuthGuard)
export class AssetsController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get()
  async list(@CurrentUser() user: AuthUser, @Query('include') include = ''): Promise<Asset[]> {
    const mine = await this.db
      .select({
        id: assets.id,
        name: assets.name,
        type: assets.type,
        location: locations.name,
        dataClasses: assets.dataClasses,
        attrs: assets.attrs,
      })
      .from(assets)
      .innerJoin(locations, eq(locations.id, assets.locationId))
      .where(and(isNull(assets.deletedAt), inScopeSql(user.scope, locations.path)))
      .orderBy(asc(assets.id));

    const extra = include
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s && s.length <= 100)
      .slice(0, 300);
    if (!extra.length) return mine;
    const others = await this.db
      .select({ id: assets.id, name: assets.name, type: assets.type, location: locations.name })
      .from(assets)
      .innerJoin(locations, eq(locations.id, assets.locationId))
      .where(and(inArray(assets.id, extra), isNull(assets.deletedAt), not(inScopeSql(user.scope, locations.path))));
    return [...mine, ...others.map((a) => ({ ...a, dataClasses: [], attrs: {}, restricted: true }))];
  }
}
