import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray, isNull, ne, or } from 'drizzle-orm';

import {
  can,
  coversAll,
  hasPermission,
  hasRootScope,
  initialsOf,
  inScope,
  newId,
  type AdminUser,
  type DirectoryUser,
  type CreateUserBody,
  type GrantInfo,
  type InviteResult,
  type UpdateUserBody,
  type UserRole,
} from '@adp/diagram-model';

import { audit, type Tx } from '../access/audit';
import { PrincipalService } from '../auth/principal.service';
import { SessionService } from '../auth/session.service';
import { TokensService } from '../auth/tokens.service';
import { apiError, pgCode } from '../common/api-error';
import { ENV, type Env } from '../config/env';
import { DB, type Db } from '../db/db.tokens';
import { changeRequests, delegations, diagrams, locations, userLocations, users } from '../db/schema';
import { MailService } from '../mail/mail.service';
import { inviteMail, resetMail } from '../mail/templates';

import type { AuthUser } from '../auth/current-user';

type UserRow = typeof users.$inferSelect;

/**
 * User management (admins). A branch admin manages only users whose grants are ALL inside the
 * admin's scope, and can only grant locations inside it. Nobody changes their own role or grants.
 * There is always at least one active admin on the root location.
 */
@Injectable()
export class UsersService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENV) private readonly env: Env,
    private readonly principals: PrincipalService,
    private readonly sessions: SessionService,
    private readonly tokens: TokensService,
    private readonly mail: MailService,
  ) {}

  /** Names for history, locks and reviews. Any signed-in user; no emails, no grants. */
  async directory(): Promise<DirectoryUser[]> {
    const rows = await this.db
      .select({ id: users.id, name: users.name, role: users.role, disabledAt: users.disabledAt })
      .from(users)
      .orderBy(asc(users.name));
    return rows.map((u) => ({ id: u.id, name: u.name, initials: initialsOf(u.name), role: u.role as UserRole, active: !u.disabledAt }));
  }

  async list(admin: AuthUser): Promise<AdminUser[]> {
    this.requireAdmin(admin);
    const rows = await this.db.select().from(users).orderBy(asc(users.name));
    const grants = await this.principals.grantsOf(rows.map((r) => r.id));
    return rows
      .map((u) => this.toAdmin(u, grants.get(u.id) ?? [], admin))
      .filter((u) => (u.grants.length ? u.grants.some((g) => inScope(admin.scope, g.path)) : hasRootScope(admin.scope)));
  }

  async create(body: CreateUserBody, admin: AuthUser): Promise<InviteResult> {
    this.requireAdmin(admin);
    const grants = await this.grantable(body.locationIds, admin);
    const id = newId();
    let link = '';
    try {
      await this.db.transaction(async (tx) => {
        await tx.insert(users).values({ id, name: body.name, email: body.email, role: body.role });
        await tx.insert(userLocations).values(grants.map((g) => ({ userId: id, locationId: g.locationId })));
        link = await this.tokens.issue(id, 'invite', admin.id, tx);
        await audit(tx, {
          actorId: admin.id,
          action: 'user.create',
          entityType: 'user',
          entityId: id,
          locationId: grants[0]?.locationId,
          details: { email: body.email, role: body.role, locations: grants.map((g) => g.name) },
        });
      });
    } catch (e) {
      if (pgCode(e) === '23505') throw apiError('conflict', `A user with the email ${body.email} already exists.`);
      throw e;
    }
    const emailed = await this.mail.send(inviteMail(body.email, body.name, link, this.env.INVITE_HOURS));
    return { user: await this.one(id, admin), emailed, ...(!emailed && { link }) };
  }

  async update(id: string, body: UpdateUserBody, admin: AuthUser): Promise<AdminUser> {
    const target = await this.manageable(id, admin);
    const newGrants = body.locationIds ? await this.grantable(body.locationIds, admin) : null;
    await this.db.transaction(async (tx) => {
      const role = body.role ?? target.row.role;
      const scope = newGrants ? newGrants.map((g) => g.path) : target.grants.map((g) => g.path);
      await this.keepRootAdmin(tx, target.row, role, scope, !!target.row.disabledAt);
      if (body.name || body.role) {
        await tx
          .update(users)
          .set({ ...(body.name && { name: body.name }), ...(body.role && { role: body.role }) })
          .where(eq(users.id, id));
      }
      if (newGrants) {
        await tx.delete(userLocations).where(eq(userLocations.userId, id));
        await tx.insert(userLocations).values(newGrants.map((g) => ({ userId: id, locationId: g.locationId })));
      }
      const cleanup = await this.releaseOutside(tx, id, scope, role);
      await audit(tx, {
        actorId: admin.id,
        action: 'user.update',
        entityType: 'user',
        entityId: id,
        locationId: (newGrants ?? target.grants)[0]?.locationId,
        details: {
          ...(body.name && body.name !== target.row.name && { name: { from: target.row.name, to: body.name } }),
          ...(body.role && body.role !== target.row.role && { role: { from: target.row.role, to: body.role } }),
          ...(newGrants && {
            locations: { from: target.grants.map((g) => g.name), to: newGrants.map((g) => g.name) },
          }),
          ...cleanup,
        },
      });
    });
    return this.one(id, admin);
  }

  /** Disable: signs out everywhere, releases edit locks (drafts kept), withdraws pending changes, ends leave cover. */
  async disable(id: string, admin: AuthUser): Promise<AdminUser> {
    const target = await this.manageable(id, admin);
    await this.db.transaction(async (tx) => {
      await this.keepRootAdmin(tx, target.row, target.row.role, target.grants.map((g) => g.path), true);
      await tx.update(users).set({ disabledAt: new Date() }).where(eq(users.id, id));
      const cleanup = await this.releaseOutside(tx, id, [], 'viewer');
      const ended = await tx
        .update(delegations)
        .set({ revokedAt: new Date() })
        .where(and(isNull(delegations.revokedAt), or(eq(delegations.fromUserId, id), eq(delegations.toUserId, id))))
        .returning({ id: delegations.id });
      await audit(tx, {
        actorId: admin.id,
        action: 'user.disable',
        entityType: 'user',
        entityId: id,
        locationId: target.grants[0]?.locationId,
        details: { ...cleanup, coverEnded: ended.length },
      });
    });
    await this.sessions.revokeUser(id);
    return this.one(id, admin);
  }

  /** Enable a disabled account, or unlock one locked by failed sign-ins. */
  async enable(id: string, admin: AuthUser): Promise<AdminUser> {
    const target = await this.manageable(id, admin);
    await this.db.transaction(async (tx) => {
      await tx.update(users).set({ disabledAt: null, failedSignIns: 0, lockedUntil: null }).where(eq(users.id, id));
      await audit(tx, {
        actorId: admin.id,
        action: target.row.disabledAt ? 'user.enable' : 'user.unlock',
        entityType: 'user',
        entityId: id,
        locationId: target.grants[0]?.locationId,
      });
    });
    return this.one(id, admin);
  }

  /** New invite link (no password yet) or password reset link. */
  async sendLink(id: string, admin: AuthUser): Promise<InviteResult> {
    const target = await this.manageable(id, admin);
    if (target.row.disabledAt) throw apiError('conflict', 'Enable the account first.');
    const invite = !target.row.passwordHash;
    const link = await this.tokens.issue(id, invite ? 'invite' : 'reset', admin.id);
    const emailed = await this.mail.send(
      invite
        ? inviteMail(target.row.email, target.row.name, link, this.env.INVITE_HOURS)
        : resetMail(target.row.email, target.row.name, link, this.env.RESET_MINUTES),
    );
    await audit(this.db, {
      actorId: admin.id,
      action: invite ? 'user.invite_sent' : 'user.reset_sent',
      entityType: 'user',
      entityId: id,
      locationId: target.grants[0]?.locationId,
      details: { emailed },
    });
    return { user: await this.one(id, admin), emailed, ...(!emailed && { link }) };
  }

  // ------------------------------------------------------------ helpers

  private requireAdmin(admin: AuthUser) {
    if (!hasPermission(admin.role, 'admin')) throw apiError('forbidden', 'Only admins can manage users.');
  }

  private async one(id: string, admin: AuthUser): Promise<AdminUser> {
    const [u] = await this.db.select().from(users).where(eq(users.id, id));
    if (!u) throw apiError('not_found', 'User not found.');
    return this.toAdmin(u, (await this.principals.grantsOf([id])).get(id) ?? [], admin);
  }

  private toAdmin(u: UserRow, grants: GrantInfo[], admin: AuthUser): AdminUser {
    const now = new Date();
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role as UserRole,
      grants,
      status: u.disabledAt
        ? 'disabled'
        : u.lockedUntil && u.lockedUntil > now
          ? 'locked'
          : u.passwordHash
            ? 'active'
            : 'invited',
      lastSignInAt: u.lastSignInAt?.toISOString() ?? null,
      createdAt: u.createdAt.toISOString(),
      canManage:
        u.id !== admin.id &&
        hasPermission(admin.role, 'admin') &&
        (grants.length ? coversAll(admin.scope, grants.map((g) => g.path)) : hasRootScope(admin.scope)),
    };
  }

  /** The target user, if this admin may change them (else 404 outside scope / 403 inside). */
  private async manageable(id: string, admin: AuthUser) {
    this.requireAdmin(admin);
    const [row] = await this.db.select().from(users).where(eq(users.id, id));
    const grants = (await this.principals.grantsOf([id])).get(id) ?? [];
    if (!row || (grants.length && !grants.some((g) => inScope(admin.scope, g.path)))) {
      throw apiError('not_found', 'User not found.');
    }
    if (row.id === admin.id) throw apiError('forbidden', 'Ask another admin to change your own account.');
    if (!this.toAdmin(row, grants, admin).canManage) {
      throw apiError('forbidden', 'This user also has access outside your locations. Ask a head-office admin.');
    }
    return { row, grants };
  }

  /** Locations the admin may grant: existing, and inside the admin's own scope (and admin role there). */
  private async grantable(locationIds: string[], admin: AuthUser): Promise<GrantInfo[]> {
    const ids = [...new Set(locationIds)];
    const rows = await this.db
      .select({ locationId: locations.id, name: locations.name, path: locations.path })
      .from(locations)
      .where(and(inArray(locations.id, ids), isNull(locations.deletedAt)));
    if (rows.length !== ids.length) throw apiError('invalid_request', 'One of the locations does not exist.');
    const outside = rows.filter((r) => !can(admin, 'admin', r.path));
    if (outside.length) {
      throw apiError('forbidden', `You can only give access to your own locations (not ${outside.map((o) => o.name).join(', ')}).`);
    }
    // a grant inside another grant adds nothing: keep the higher one
    return rows.filter((r) => !rows.some((o) => o !== r && r.path.startsWith(o.path)));
  }

  /** Refuse a change that would leave no active admin with root access. */
  private async keepRootAdmin(tx: Tx, target: UserRow, role: UserRole, scope: string[], disabling: boolean) {
    const wasRootAdmin = target.role === 'admin' && !target.disabledAt && hasRootScope((await this.principals.grantsOf([target.id])).get(target.id)?.map((g) => g.path) ?? []);
    const staysRootAdmin = role === 'admin' && !disabling && hasRootScope(scope);
    if (!wasRootAdmin || staysRootAdmin) return;
    const others = await tx
      .select({ id: users.id })
      .from(users)
      .innerJoin(userLocations, eq(userLocations.userId, users.id))
      .innerJoin(locations, eq(locations.id, userLocations.locationId))
      .where(and(eq(users.role, 'admin'), isNull(users.disabledAt), ne(users.id, target.id), isNull(locations.parentId), isNull(locations.deletedAt)));
    if (!others.length) throw apiError('conflict', 'This is the last head-office admin. Make someone else a head-office admin first.');
  }

  /**
   * After a user loses access (scope change, role change, disable): release their edit locks on
   * diagrams they can no longer edit (drafts are kept) and withdraw their pending changes there.
   */
  private async releaseOutside(tx: Tx, userId: string, scope: string[], role: UserRole) {
    const locked = await tx
      .select({ id: diagrams.id, path: locations.path })
      .from(diagrams)
      .innerJoin(locations, eq(locations.id, diagrams.locationId))
      .where(eq(diagrams.lockedBy, userId));
    const lose = locked.filter((d) => !can({ id: userId, role, scope }, 'edit', d.path)).map((d) => d.id);
    if (lose.length) {
      await tx.update(diagrams).set({ lockedBy: null, lockedAt: null, lockSeenAt: null }).where(inArray(diagrams.id, lose));
    }
    const pending = await tx
      .select({ id: changeRequests.id, path: locations.path })
      .from(changeRequests)
      .innerJoin(diagrams, eq(diagrams.id, changeRequests.diagramId))
      .innerJoin(locations, eq(locations.id, diagrams.locationId))
      .where(and(eq(changeRequests.submittedBy, userId), eq(changeRequests.status, 'pending')));
    const withdraw = pending.filter((c) => !can({ id: userId, role, scope }, 'edit', c.path)).map((c) => c.id);
    if (withdraw.length) {
      await tx.update(changeRequests).set({ status: 'withdrawn' }).where(inArray(changeRequests.id, withdraw));
    }
    return { ...(lose.length && { locksReleased: lose.length }), ...(withdraw.length && { changesWithdrawn: withdraw.length }) };
  }
}
