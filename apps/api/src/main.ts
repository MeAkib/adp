import { Logger } from '@nestjs/common';

import { createApp, GLOBAL_PREFIX } from './app/setup';
import { DB, type Db } from './db/db.tokens';
import { bootstrapAdmin } from './db/first-admin';
import { migrateOnStart } from './db/migrate';

/**
 * API for the web app: sign-in, diagrams (workflow commands), assets, locations, users,
 * leave cover and the audit log. Everything is scoped to the signed-in user's locations.
 */
async function bootstrap() {
  // Docker: bring the schema up to date before serving (MIGRATIONS_DIR = the copied drizzle/ folder)
  if (process.env.MIGRATE_ON_START === 'true' && process.env.DATABASE_URL) {
    await migrateOnStart(process.env.DATABASE_URL, process.env.MIGRATIONS_DIR ?? 'drizzle');
  }
  const { app, env } = await createApp();
  await bootstrapAdmin(app.get<Db>(DB), env, (m) => Logger.log(m, 'Bootstrap'));
  const port = env.API_PORT;
  // 0.0.0.0 so it works inside Docker
  await app.listen(port, '0.0.0.0');
  // Set when Nx waits for this server to be ready
  if (process.env.NX_READY_SIGNAL_SOCKET) {
    try {
      const load = new Function('s', 'return import(s)') as (
        s: string,
      ) => Promise<{ emitReadySignal(server: unknown): boolean }>;
      (await load('@nx/js/ready-signal')).emitReadySignal(app.getHttpServer());
    } catch {
      // @nx/js isn't installed
    }
  }
  Logger.log(`API running on http://localhost:${port}/${GLOBAL_PREFIX}`);
}

bootstrap();
