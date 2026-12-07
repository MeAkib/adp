import { Controller, Get, Inject, Query, UseGuards } from '@nestjs/common';
import { alias } from 'drizzle-orm/pg-core';
import { and, desc, eq, lt, sql, type SQL } from 'drizzle-orm';

import { hasPermission, hasRootScope, type AuditEntry } from '@adp/diagram-model';

import { inScopeSql } from '../access/scope';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser, type AuthUser } from '../auth/current-user';
import { apiError } from '../common/api-error';
import { DB, type Db } from '../db/db.tokens';
import { auditLog, diagrams, locations, users } from '../db/schema';

const actor = alias(users, 'actor');
const target = alias(users, 'target');

/**
 * /api/audit — admins. Head-office admins see everything; branch admins see rows for
 * locations in their scope. `?entityId=` filters to one diagram/user; `?before=<id>` pages back.
 */
@Controller('audit')
@UseGuards(AuthGuard)
export class AuditController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query('entityId') entityId?: string,
    @Query('before') before?: string,
    @Query('limit') limit = '100',
  ): Promise<AuditEntry[]> {
    if (!hasPermission(user.role, 'admin')) throw apiError('forbidden', 'Only admins can read the audit log.');
    const where: SQL[] = [];
    if (!hasRootScope(user.scope)) where.push(and(sql`${auditLog.locationId} is not null`, inScopeSql(user.scope, locations.path)) as SQL);
    if (entityId) where.push(eq(auditLog.entityId, entityId.slice(0, 100)));
    if (before && /^\d+$/.test(before)) where.push(lt(auditLog.id, Number(before)));
    const rows = await this.db
      .select({
        a: auditLog,
        actorName: actor.name,
        location: locations.name,
        diagramName: diagrams.name,
        userName: target.name,
      })
      .from(auditLog)
      .leftJoin(actor, eq(actor.id, auditLog.actorId))
      .leftJoin(locations, eq(locations.id, auditLog.locationId))
      .leftJoin(diagrams, and(eq(auditLog.entityType, 'diagram'), eq(sql`${diagrams.id}::text`, auditLog.entityId)))
      .leftJoin(target, and(eq(auditLog.entityType, 'user'), eq(sql`${target.id}::text`, auditLog.entityId)))
      .where(where.length ? and(...where) : undefined)
      .orderBy(desc(auditLog.id))
      .limit(Math.min(500, Math.max(1, Number(limit) || 100)));
    return rows.map((r) => ({
      id: r.a.id,
      at: r.a.at.toISOString(),
      actorId: r.a.actorId,
      actorName: r.actorName,
      onBehalfOf: r.a.onBehalfOf,
      action: r.a.action,
      entityType: r.a.entityType,
      entityId: r.a.entityId,
      entityName: r.diagramName ?? r.userName ?? (r.a.entityType === 'location' ? r.location : null),
      location: r.location,
      // big draft copies stay in the database; the list shows what happened, not the documents
      details: Object.fromEntries(Object.entries(r.a.details).filter(([k]) => k !== 'previousDraft')),
    }));
  }
}


