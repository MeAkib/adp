/**
 * First admin of a new installation (no default password, ever):
 *
 *   pnpm admin:create --email it.lead@client.com --name "IT Lead" [--org "B&G Group"]
 *
 * Creates the root location (the organization) if there is none, an admin with a grant on it,
 * and prints a one-time link to set the password (also emailed when SMTP_HOST is set).
 * In Docker, BOOTSTRAP_ADMIN_EMAIL does the same on the first start (see compose.yaml).
 */
import { parseArgs } from 'node:util';

import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

import { loadEnv } from '../config/env';

import { createFirstAdmin } from './first-admin';
import * as schema from './schema';

import type { Db } from './db.tokens';

async function main() {
  const { values } = parseArgs({
    options: { email: { type: 'string' }, name: { type: 'string' }, org: { type: 'string', default: 'Organization' } },
  });
  if (!values.email || !values.name) {
    console.error('Usage: pnpm admin:create --email <email> --name "<full name>" [--org "<organization>"]');
    process.exit(2);
  }
  const env = loadEnv();
  const pool = new Pool({ connectionString: env.DATABASE_URL, max: 1 });
  try {
    const db = drizzle({ client: pool, schema }) as unknown as Db;
    const { link, emailed } = await createFirstAdmin(db, env, {
      email: values.email,
      name: values.name,
      org: values.org ?? 'Organization',
    });
    console.log(
      `Admin ${values.email} created${emailed ? ' and emailed' : ''}. Set the password here (valid ${env.INVITE_HOURS} h):\n${link}`,
    );
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  console.error(
    (e as { cause?: { code?: string } }).cause?.code === '23505' ? 'A user with this email already exists.' : e,
  );
  process.exit(1);
});
