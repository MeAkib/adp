import {
  Global,
  Inject,
  Logger,
  Module,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { ENV, type Env } from '../config/env';
import { DB, PG_POOL } from './db.tokens';
import * as schema from './schema';

/**
 * One connection pool for the whole app. Inject the Drizzle client with `@Inject(DB) db: Db`.
 * The pool connects lazily: the API starts even if the DB is down; /api/health/ready reports it.
 */
@Global()
@Module({
  providers: [
    {
      provide: PG_POOL,
      inject: [ENV],
      useFactory: (env: Env) => {
        const pool = new Pool({
          connectionString: env.DATABASE_URL,
          max: env.DB_POOL_MAX,
          application_name: 'adp-api',
        });
        // An idle client can lose its connection (DB restart). Without this handler Node crashes.
        pool.on('error', (err) =>
          new Logger('PgPool').error(`Idle client error: ${err.message}`),
        );
        return pool;
      },
    },
    {
      provide: DB,
      inject: [PG_POOL],
      useFactory: (pool: Pool) => drizzle({ client: pool, schema }),
    },
  ],
  exports: [DB],
})
export class DbModule implements OnApplicationShutdown {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async onApplicationShutdown() {
    await this.pool.end();
  }
}
