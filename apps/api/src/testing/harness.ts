/**
 * Integration-test harness: real PostgreSQL 18, migrations, demo seed, and the services wired
 * by hand (no HTTP). For HTTP tests (cookies, guards) see `createTestApp`.
 *
 *   TEST_DATABASE_URL=postgres://adp:adp_dev_password@localhost:5432/adp_test pnpm nx test api
 */
import { join } from 'node:path';

import { Logger } from '@nestjs/common';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

import { DEMO_USERS } from '@adp/diagram-model';

import { PrincipalService } from '../auth/principal.service';
import { SessionService } from '../auth/session.service';
import { TokensService } from '../auth/tokens.service';
import { parseEnv, type Env } from '../config/env';
import { seed } from '../db/seed';
import * as schema from '../db/schema';
import { DelegationsService } from '../delegations/delegations.service';
import { DiagramNotifyService } from '../diagrams/diagram-notify.service';
import { DiagramsQuery } from '../diagrams/diagrams.query';
import { DiagramsService } from '../diagrams/diagrams.service';
import { LocationsService } from '../locations/locations.service';
import { MailService } from '../mail/mail.service';
import { UsersService } from '../users/users.service';

import type { AuthUser } from '../auth/current-user';
import type { Db } from '../db/db.tokens';

export const TEST_URL = process.env.TEST_DATABASE_URL;
/** `describe` when a test database is configured, else `describe.skip`. */
export const dbSuite = TEST_URL ? describe : describe.skip;

export const testEnv = (vars: Record<string, string> = {}): Env =>
  parseEnv({ DATABASE_URL: TEST_URL ?? 'postgres://x', NODE_ENV: 'test', AUTH_MODE: 'dev', ...vars });

export interface Harness {
  pool: Pool;
  db: Db;
  env: Env;
  principals: PrincipalService;
  query: DiagramsQuery;
  diagrams: DiagramsService;
  locations: LocationsService;
  users: UsersService;
  delegations: DelegationsService;
  /** Load a demo user by first name (fresh from the DB: role, grants, cover). */
  as(firstName: string): Promise<AuthUser>;
  close(): Promise<void>;
}

export async function createHarness(vars: Record<string, string> = {}): Promise<Harness> {
  Logger.overrideLogger(false);
  const pool = new Pool({ connectionString: TEST_URL });
  const db = drizzle({ client: pool, schema }) as unknown as Db;
  await migrate(db, { migrationsFolder: join(__dirname, '../../drizzle') });
  const env = testEnv(vars);
  const principals = new PrincipalService(db);
  const mail = new MailService(env);
  const sessions = new SessionService(db, env);
  const tokens = new TokensService(db, env);
  const query = new DiagramsQuery(db, env);
  return {
    pool,
    db,
    env,
    principals,
    query,
    diagrams: new DiagramsService(db, env, query, new DiagramNotifyService(db, env, mail)),
    locations: new LocationsService(db),
    users: new UsersService(db, env, principals, sessions, tokens, mail),
    delegations: new DelegationsService(db, principals),
    async as(firstName) {
      const u = DEMO_USERS.find((x) => x.name.startsWith(firstName));
      if (!u) throw new Error(firstName);
      const p = await principals.load(u.id);
      if (!p) throw new Error(`${firstName} is disabled`);
      return p;
    },
    close: () => pool.end(),
  };
}

export const reseed = () => seed(TEST_URL as string);

/** 'ok' or the API error code a promise failed with. */
export async function code(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return 'ok';
  } catch (e) {
    return (e as { getResponse?: () => { code: string } }).getResponse?.().code ?? String(e);
  }
}
