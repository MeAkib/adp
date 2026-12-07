import { createHash, randomBytes } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import { and, eq, lt, ne, or } from 'drizzle-orm';

import { ENV, cookieSecure, type Env } from '../config/env';
import { DB, type Db } from '../db/db.tokens';
import { sessions } from '../db/schema';

import type { FastifyReply } from 'fastify';

export const SESSION_COOKIE = 'adp_session';

/** Random token for cookies and emailed links; the DB stores only its SHA-256. */
export const newToken = () => randomBytes(32).toString('base64url');
export const tokenId = (token: string) => createHash('sha256').update(token).digest('hex');

/** Only write last_seen_at once a minute (not on every request). */
const TOUCH_MS = 60_000;

/**
 * Server-side sessions: revocable at once (sign-out, disable, password change), and the idle
 * timeout is enforced here, not trusted to the browser.
 */
@Injectable()
export class SessionService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async create(userId: string, meta: { userAgent?: string; ip?: string } = {}): Promise<string> {
    const token = newToken();
    await this.db.insert(sessions).values({
      id: tokenId(token),
      userId,
      expiresAt: new Date(Date.now() + this.env.SESSION_MAX_HOURS * 3_600_000),
      userAgent: (meta.userAgent ?? '').slice(0, 300),
      ip: meta.ip ?? '',
    });
    // housekeeping: drop this user's dead sessions
    await this.db
      .delete(sessions)
      .where(and(eq(sessions.userId, userId), or(lt(sessions.expiresAt, new Date()), lt(sessions.lastSeenAt, this.idleCutoff()))));
    return token;
  }

  /** The user id of a live session, or null (unknown, idle too long, or expired). */
  async resolve(token: string): Promise<string | null> {
    const id = tokenId(token);
    const [s] = await this.db.select().from(sessions).where(eq(sessions.id, id));
    if (!s) return null;
    const now = Date.now();
    if (s.expiresAt.getTime() <= now || s.lastSeenAt < this.idleCutoff()) {
      await this.db.delete(sessions).where(eq(sessions.id, id));
      return null;
    }
    if (now - s.lastSeenAt.getTime() > TOUCH_MS) {
      await this.db.update(sessions).set({ lastSeenAt: new Date(now) }).where(eq(sessions.id, id));
    }
    return s.userId;
  }

  async revoke(token: string) {
    await this.db.delete(sessions).where(eq(sessions.id, tokenId(token)));
  }

  /** Sign the user out everywhere (disable, password change). `keep` = the current session's token. */
  async revokeUser(userId: string, keep?: string) {
    await this.db
      .delete(sessions)
      .where(keep ? and(eq(sessions.userId, userId), ne(sessions.id, tokenId(keep))) : eq(sessions.userId, userId));
  }

  setCookie(reply: FastifyReply, token: string) {
    reply.setCookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: cookieSecure(this.env),
      path: '/',
      maxAge: this.env.SESSION_MAX_HOURS * 3600,
    });
  }

  clearCookie(reply: FastifyReply) {
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
  }

  private idleCutoff() {
    return new Date(Date.now() - this.env.SESSION_IDLE_MINUTES * 60_000);
  }
}
