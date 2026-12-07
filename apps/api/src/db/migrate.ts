import { Logger } from '@nestjs/common';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

/**
 * Apply pending SQL migrations at start-up (Docker: MIGRATE_ON_START=true). Safe to run on every
 * start: Drizzle records applied migrations and skips them. Locally use `pnpm db:migrate` instead.
 */
export async function migrateOnStart(databaseUrl: string, migrationsFolder: string) {
  const pool = new Pool({ connectionString: databaseUrl, max: 1 });
  try {
    await migrate(drizzle({ client: pool }), { migrationsFolder });
    Logger.log(`Database migrations applied from ${migrationsFolder}`, 'Migrate');
  } finally {
    await pool.end();
  }
}
