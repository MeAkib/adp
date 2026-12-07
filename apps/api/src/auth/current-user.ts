import { createParamDecorator, type ExecutionContext } from '@nestjs/common';

import type { CoverGrant, GrantInfo, Principal, UserRole } from '@adp/diagram-model';

/**
 * The signed-in user, loaded fresh from the database on every request (role, grants and
 * active leave cover), so a role change or a disabled account takes effect at once.
 */
export interface AuthUser extends Principal {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  /** Grant paths. */
  scope: string[];
  grants: GrantInfo[];
  /** Active leave cover where this user covers someone else. */
  covers: CoverGrant[];
}

/** `@CurrentUser() user: AuthUser` — set by the auth guard. */
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  const req = ctx.switchToHttp().getRequest<{ user?: AuthUser }>();
  if (!req.user) throw new Error('CurrentUser used on a route without AuthGuard');
  return req.user;
});
