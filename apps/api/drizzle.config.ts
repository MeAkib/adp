import { defineConfig } from 'drizzle-kit';

// drizzle-kit runs from the workspace root (pnpm db:*), so paths are relative to it.
try {
  process.loadEnvFile();
} catch {
  /* no .env: use variables from the shell */
}

export default defineConfig({
  dialect: 'postgresql',
  schema: './apps/api/src/db/schema.ts',
  out: './apps/api/drizzle',
  dbCredentials: { url: process.env.DATABASE_URL ?? '' },
  strict: true,
  verbose: true,
});
