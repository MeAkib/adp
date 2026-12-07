import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';

import { apiError } from '../common/api-error';
import { ENV, type Env } from '../config/env';

import { PrincipalService } from './principal.service';
import { SESSION_COOKIE, SessionService } from './session.service';

import type { AuthUser } from './current-user';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Header every state-changing request from the web app sends. A cross-site form cannot send it. */
export const CLIENT_HEADER = 'x-adp-client';

interface Req {
  method: string;
  headers: Record<string, unknown>;
  cookies?: Record<string, string | undefined>;
  user?: AuthUser;
}

/**
 * Who is calling. Answers only "who"; what they may do is checked in the services
 * (inside the transaction, against the locked row), with the shared policy from @adp/diagram-model.
 *
 * - Session cookie (normal sign-in).
 * - AUTH_MODE=dev also accepts `x-user-id` (tests, scripts). env.ts refuses dev mode in production.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly sessions: SessionService,
    private readonly principals: PrincipalService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<Req>();
    const userId = await this.identify(req);
    if (!userId) throw apiError('unauthenticated', 'Please sign in.');
    const user = await this.principals.load(userId);
    if (!user) throw apiError('unauthenticated', 'Your account is not active. Please sign in again.');
    req.user = user;
    return true;
  }

  private async identify(req: Req): Promise<string | null> {
    const token = req.cookies?.[SESSION_COOKIE];
    if (token) {
      // CSRF defence in depth (the cookie is SameSite=Lax already)
      if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers[CLIENT_HEADER] === undefined) {
        throw apiError('forbidden', `Missing ${CLIENT_HEADER} header.`);
      }
      return this.sessions.resolve(token);
    }
    if (this.env.AUTH_MODE === 'dev') {
      const id = req.headers['x-user-id'];
      if (typeof id === 'string' && UUID.test(id)) return id;
    }
    return null;
  }
}
