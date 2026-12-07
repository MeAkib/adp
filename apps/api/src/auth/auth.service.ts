import { Inject, Injectable } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';

import { initialsOf, type SessionUser } from '@adp/diagram-model';

import { audit } from '../access/audit';
import { apiError } from '../common/api-error';
import { ENV, mailConfigured, type Env } from '../config/env';
import { DB, type Db } from '../db/db.tokens';
import { users } from '../db/schema';
import { MailService } from '../mail/mail.service';
import { resetMail } from '../mail/templates';

import { dummyHash, hashPassword, verifyPassword } from './password';
import { SessionService } from './session.service';
import { TokensService } from './tokens.service';

import type { AuthUser } from './current-user';

const WRONG = 'Email or password is wrong.';

@Injectable()
export class AuthService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENV) private readonly env: Env,
    private readonly sessions: SessionService,
    private readonly tokens: TokensService,
    private readonly mail: MailService,
  ) {}

  /**
   * Email + password → session token. Same message for unknown email, wrong password and
   * disabled account. After SIGN_IN_MAX_FAILS failures the account locks for SIGN_IN_LOCK_MINUTES.
   */
  async signIn(email: string, password: string, meta: { userAgent?: string; ip?: string }): Promise<string> {
    const [u] = await this.db
      .select()
      .from(users)
      .where(eq(sql`lower(${users.email})`, email.trim().toLowerCase()));
    if (!u || !u.passwordHash || u.disabledAt) {
      await verifyPassword(await dummyHash(), password); // same timing as a real check
      throw apiError('unauthenticated', WRONG);
    }
    if (u.lockedUntil && u.lockedUntil > new Date()) {
      const min = Math.ceil((u.lockedUntil.getTime() - Date.now()) / 60_000);
      throw apiError('too_many_attempts', `Too many failed sign-ins. Try again in ${min} minute${min === 1 ? '' : 's'}, or reset your password.`);
    }
    if (!(await verifyPassword(u.passwordHash, password))) {
      const fails = u.failedSignIns + 1;
      const lock = fails >= this.env.SIGN_IN_MAX_FAILS;
      await this.db.transaction(async (tx) => {
        await tx
          .update(users)
          .set({
            failedSignIns: lock ? 0 : fails,
            lockedUntil: lock ? new Date(Date.now() + this.env.SIGN_IN_LOCK_MINUTES * 60_000) : u.lockedUntil,
          })
          .where(eq(users.id, u.id));
        await audit(tx, {
          actorId: null,
          action: lock ? 'auth.locked' : 'auth.sign_in_failed',
          entityType: 'user',
          entityId: u.id,
          details: { ip: meta.ip ?? '' },
        });
      });
      if (lock) {
        throw apiError('too_many_attempts', `Too many failed sign-ins. Try again in ${this.env.SIGN_IN_LOCK_MINUTES} minutes, or reset your password.`);
      }
      throw apiError('unauthenticated', WRONG);
    }
    await this.db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({ failedSignIns: 0, lockedUntil: null, lastSignInAt: new Date() })
        .where(eq(users.id, u.id));
      await audit(tx, { actorId: u.id, action: 'auth.sign_in', entityType: 'user', entityId: u.id, details: { ip: meta.ip ?? '' } });
    });
    return this.sessions.create(u.id, meta);
  }

  me(user: AuthUser): SessionUser {
    return {
      id: user.id,
      name: user.name,
      initials: initialsOf(user.name),
      email: user.email,
      role: user.role,
      grants: user.grants,
      scope: user.scope,
      covers: user.covers,
      settings: {
        approvalSteps: this.env.APPROVAL_STEPS,
        lockIdleMinutes: this.env.LOCK_IDLE_MINUTES,
        mailConfigured: mailConfigured(this.env),
      },
    };
  }

  /** For the set-password page: who is this link for? */
  async checkToken(token: string) {
    const t = await this.tokens.peek(token);
    if (!t) throw apiError('not_found', 'This link is not valid any more. Ask for a new one.');
    const [u] = await this.db.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, t.userId));
    return { purpose: t.purpose, name: u?.name ?? '', email: u?.email ?? '' };
  }

  /** Invite or reset link + new password → signed in. Ends all other sessions. */
  async setPassword(token: string, password: string, meta: { userAgent?: string; ip?: string }): Promise<string> {
    const passwordHash = await hashPassword(password);
    const userId = await this.db.transaction(async (tx) => {
      const t = await this.tokens.consume(token, tx);
      if (!t) throw apiError('not_found', 'This link is not valid any more. Ask for a new one.');
      const [u] = await tx
        .update(users)
        .set({ passwordHash, failedSignIns: 0, lockedUntil: null, lastSignInAt: new Date() })
        .where(eq(users.id, t.userId))
        .returning({ id: users.id, disabledAt: users.disabledAt });
      if (!u || u.disabledAt) throw apiError('not_found', 'This account is not active.');
      await audit(tx, {
        actorId: u.id,
        action: t.purpose === 'invite' ? 'auth.invite_accepted' : 'auth.password_reset',
        entityType: 'user',
        entityId: u.id,
      });
      return u.id;
    });
    await this.sessions.revokeUser(userId);
    return this.sessions.create(userId, meta);
  }

  /** Always succeeds from the caller's view (no account discovery). */
  async forgotPassword(email: string): Promise<void> {
    const [u] = await this.db
      .select()
      .from(users)
      .where(eq(sql`lower(${users.email})`, email.trim().toLowerCase()));
    if (!u || u.disabledAt) return;
    const link = await this.tokens.issue(u.id, 'reset', null);
    await this.mail.send(resetMail(u.email, u.name, link, this.env.RESET_MINUTES));
    await audit(this.db, { actorId: null, action: 'auth.reset_requested', entityType: 'user', entityId: u.id });
  }

  async changePassword(user: AuthUser, current: string, password: string, sessionToken?: string) {
    const [u] = await this.db.select({ hash: users.passwordHash }).from(users).where(eq(users.id, user.id));
    if (!u?.hash || !(await verifyPassword(u.hash, current))) {
      throw apiError('invalid_request', 'Your current password is wrong.');
    }
    await this.db.update(users).set({ passwordHash: await hashPassword(password) }).where(eq(users.id, user.id));
    await audit(this.db, { actorId: user.id, action: 'auth.password_changed', entityType: 'user', entityId: user.id });
    await this.sessions.revokeUser(user.id, sessionToken);
  }
}
