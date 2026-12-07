import fastifyCookie from '@fastify/cookie';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';

import { CLIENT_HEADER } from '../auth/auth.guard';
import { ENV, type Env } from '../config/env';

import { AppModule } from './app.module';

export const GLOBAL_PREFIX = 'api';

/** Create and configure the app (shared by main.ts and the HTTP integration tests). */
export async function createApp(): Promise<{ app: NestFastifyApplication; env: Env }> {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    // TRUST_PROXY=true behind a reverse proxy: the client IP (audit log) comes from X-Forwarded-For
    new FastifyAdapter({ trustProxy: process.env.TRUST_PROXY === 'true' }),
    { logger: process.env.NODE_ENV === 'test' ? false : undefined },
  );
  const env = app.get<Env>(ENV);
  app.setGlobalPrefix(GLOBAL_PREFIX);
  // session cookie (sign-in)
  await app.register(fastifyCookie);
  app.enableCors({
    origin: env.WEB_ORIGIN,
    // the session cookie must be sent with cross-origin requests from the web app
    credentials: true,
    // PUT (autosave), PATCH and DELETE must be listed: the browser blocks anything else.
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    // x-adp-client: CSRF guard header. x-user-id: AUTH_MODE=dev only.
    allowedHeaders: ['content-type', CLIENT_HEADER, 'x-user-id'],
  });
  // Runs onApplicationShutdown (closes the DB pool) on Ctrl+C / docker stop.
  app.enableShutdownHooks();
  return { app, env };
}
