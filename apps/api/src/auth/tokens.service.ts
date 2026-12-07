import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gt, isNull } from 'drizzle-orm';

import { appUrl, ENV, type Env } from '../config/env';
import { DB, type Db } from '../db/db.tokens';
import { userTokens } from '../db/schema';

import { newToken, tokenId } from './session.service';

import type { Tx } from '../access/audit';

export type TokenPurpose = 'invite' | 'reset';

/** One-time links for "set your password" (invite) and "reset your password". */
@Injectable()
export class TokensService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** New link; older unused links of the same kind stop working. Returns the full URL. */
  async issue(userId: string, purpose: TokenPurpose, createdBy: string | null, tx: Tx | Db = this.db): Promise<string> {
    const token = newToken();
    const ms = purpose === 'invite' ? this.env.INVITE_HOURS * 3_600_000 : this.env.RESET_MINUTES * 60_000;
    await tx
      .update(userTokens)
      .set({ usedAt: new Date() })
      .where(and(eq(userTokens.userId, userId), eq(userTokens.purpose, purpose), isNull(userTokens.usedAt)));
    await tx.insert(userTokens).values({
      id: tokenId(token),
      userId,
      purpose,
      createdBy,
      expiresAt: new Date(Date.now() + ms),
    });
    return `${appUrl(this.env)}/set-password?token=${token}`;
  }

  /** A valid, unused link → its user and purpose. Does not use it up. */
  async peek(token: string, tx: Tx | Db = this.db) {
    const [t] = await tx
      .select({ id: userTokens.id, userId: userTokens.userId, purpose: userTokens.purpose })
      .from(userTokens)
      .where(and(eq(userTokens.id, tokenId(token)), isNull(userTokens.usedAt), gt(userTokens.expiresAt, new Date())));
    return t ?? null;
  }

  /** Use the link up (inside the transaction that sets the password). */
  async consume(token: string, tx: Tx) {
    const t = await this.peek(token, tx);
    if (!t) return null;
    const used = await tx
      .update(userTokens)
      .set({ usedAt: new Date() })
      .where(and(eq(userTokens.id, t.id), isNull(userTokens.usedAt)))
      .returning({ id: userTokens.id });
    return used.length ? t : null;
  }
}
