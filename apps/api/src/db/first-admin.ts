import { count, isNull } from 'drizzle-orm';

import { childPath, newId } from '@adp/diagram-model';

import { audit } from '../access/audit';
import { TokensService } from '../auth/tokens.service';
import { MailService } from '../mail/mail.service';
import { inviteMail } from '../mail/templates';

import * as schema from './schema';

import type { Env } from '../config/env';
import type { Db } from './db.tokens';

/**
 * Creates the root location (the organization) if there is none, an admin with a grant on it, and a
 * one-time link to set the password (emailed when SMTP is set up). Never a default password.
 */
export async function createFirstAdmin(db: Db, env: Env, o: { email: string; name: string; org: string }) {
  const id = newId();
  const link = await db.transaction(async (tx) => {
    let [root] = await tx.select().from(schema.locations).where(isNull(schema.locations.parentId));
    if (!root) {
      const rid = newId();
      [root] = await tx
        .insert(schema.locations)
        .values({ id: rid, name: o.org, parentId: null, path: childPath(null, rid) })
        .returning();
    }
    await tx.insert(schema.users).values({ id, email: o.email, name: o.name, role: 'admin' });
    await tx.insert(schema.userLocations).values({ userId: id, locationId: root.id });
    await audit(tx, {
      actorId: null,
      action: 'user.create',
      entityType: 'user',
      entityId: id,
      locationId: root.id,
      details: { via: 'first-admin' },
    });
    return new TokensService(db, env).issue(id, 'invite', null, tx);
  });
  const emailed = await new MailService(env).send(inviteMail(o.email, o.name, link, env.INVITE_HOURS));
  return { link, emailed };
}

/** Docker: BOOTSTRAP_ADMIN_EMAIL (+ _NAME, BOOTSTRAP_ORG) creates the first admin when there are no users yet. */
export async function bootstrapAdmin(db: Db, env: Env, log: (m: string) => void) {
  const email = process.env.BOOTSTRAP_ADMIN_EMAIL;
  if (!email) return;
  const [{ n }] = await db.select({ n: count() }).from(schema.users);
  if (n > 0) return;
  const { link, emailed } = await createFirstAdmin(db, env, {
    email,
    name: process.env.BOOTSTRAP_ADMIN_NAME ?? 'Administrator',
    org: process.env.BOOTSTRAP_ORG ?? 'Organization',
  });
  log(
    `First admin ${email} created${emailed ? ' and emailed' : ''}. Set the password here (valid ${env.INVITE_HOURS} h): ${link}`,
  );
}
