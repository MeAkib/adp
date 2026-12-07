import { z } from 'zod';

/** Typed, validated environment. Fails fast at startup instead of at the first query. */
const EnvSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  /** Not PORT: Nx loads the root .env into every task, so PORT would also move the web dev server. */
  API_PORT: z.coerce.number().int().positive().default(3333),
  WEB_ORIGIN: z.string().default('http://localhost:3000'),
  DATABASE_URL: z
    .string()
    .regex(/^postgres(ql)?:\/\//, 'must start with postgres://'),
  DB_POOL_MAX: z.coerce.number().int().positive().default(10),
  /**
   * How users are identified.
   * - `session` (default): sign-in with email + password, server-side session cookie.
   * - `dev`: also trusts an `x-user-id` header (integration tests, scripts). Never allowed in production.
   */
  AUTH_MODE: z.enum(['session', 'dev']).default('session'),
  /** Public URL of the web app, used in emailed links. Defaults to WEB_ORIGIN. */
  APP_URL: z.string().optional(),
  /** NFR: sign out after 30 minutes without activity. */
  SESSION_IDLE_MINUTES: z.coerce.number().int().positive().default(30),
  /** Absolute session limit, even when active. */
  SESSION_MAX_HOURS: z.coerce.number().int().positive().default(12),
  /** Cookie `Secure` flag. Default: on in production (HTTPS), off for http://localhost. */
  COOKIE_SECURE: z.stringbool().optional(),
  /** NFR: lock the account for 15 minutes after 5 failed sign-ins. */
  SIGN_IN_MAX_FAILS: z.coerce.number().int().positive().default(5),
  SIGN_IN_LOCK_MINUTES: z.coerce.number().int().positive().default(15),
  INVITE_HOURS: z.coerce.number().int().positive().default(72),
  RESET_MINUTES: z.coerce.number().int().positive().default(60),
  /**
   * Mail (invites, password resets, change notifications). Empty SMTP_HOST = no mail server:
   * emails are written to the API log and admins get copyable links instead.
   * Local development: Mailpit from compose.yaml (SMTP_HOST=localhost, SMTP_PORT=1025, inbox on :8025).
   */
  SMTP_HOST: z.string().default(''),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
  SMTP_SECURE: z.stringbool().default(false),
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),
  MAIL_FROM: z.string().default('Architecture Platform <no-reply@adp.local>'),
  /** 1 = one approval; 2 = reviewer, then a different approver (open question for the BA). */
  APPROVAL_STEPS: z.coerce
    .number()
    .pipe(z.union([z.literal(1), z.literal(2)]))
    .default(1),
  /** An edit lock with no activity for this long can be taken over by another editor. */
  LOCK_IDLE_MINUTES: z.coerce.number().int().positive().default(480),
});

export type Env = z.infer<typeof EnvSchema>;

/** Injection token (like an Angular InjectionToken). */
export const ENV = Symbol('ENV');

export function loadEnv(): Env {
  // Local dev: read ./.env if it exists. In Docker the variables come from the container.
  // Variables already set in the environment win over the file.
  try {
    process.loadEnvFile();
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
  }
  return parseEnv(process.env);
}

/** Validate variables (tests pass their own object). */
export function parseEnv(vars: Record<string, string | undefined>): Env {
  const result = EnvSchema.safeParse(vars);
  if (!result.success) {
    throw new Error(
      `Invalid environment variables (see .env.example):\n${z.prettifyError(result.error)}`,
    );
  }
  if (result.data.NODE_ENV === 'production' && result.data.AUTH_MODE === 'dev') {
    throw new Error(
      'AUTH_MODE=dev trusts a header for identity and must not run in production.',
    );
  }
  return result.data;
}

/** Settings derived from the environment (one place for the defaults that depend on others). */
export const appUrl = (env: Env) => (env.APP_URL ?? env.WEB_ORIGIN).replace(/\/$/, '');
export const cookieSecure = (env: Env) => env.COOKIE_SECURE ?? env.NODE_ENV === 'production';
export const mailConfigured = (env: Env) => env.SMTP_HOST !== '';
