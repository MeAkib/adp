import { Body, Controller, Get, HttpCode, Post, Query, Req, Res, UseGuards } from '@nestjs/common';

import {
  ChangePasswordBody,
  ForgotPasswordBody,
  SetPasswordBody,
  SignInBody,
  type SessionUser,
} from '@adp/diagram-model';

import { apiError } from '../common/api-error';
import { ZodPipe } from '../common/zod.pipe';

import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { CurrentUser, type AuthUser } from './current-user';
import { PrincipalService } from './principal.service';
import { SESSION_COOKIE, SessionService } from './session.service';

import type { FastifyReply, FastifyRequest } from 'fastify';

const meta = (req: FastifyRequest) => ({ userAgent: String(req.headers['user-agent'] ?? ''), ip: req.ip });

/** /api/auth — sign-in, sign-out, set/reset/change password. */
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly principals: PrincipalService,
  ) {}

  @Post('sign-in')
  @HttpCode(200)
  async signIn(
    @Body(new ZodPipe(SignInBody)) body: SignInBody,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<SessionUser> {
    const token = await this.auth.signIn(body.email, body.password, meta(req));
    return this.startSession(token, reply);
  }

  @Post('sign-out')
  @HttpCode(204)
  async signOut(@Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const token = req.cookies[SESSION_COOKIE];
    if (token) await this.sessions.revoke(token);
    this.sessions.clearCookie(reply);
  }

  @Get('me')
  @UseGuards(AuthGuard)
  me(@CurrentUser() user: AuthUser): SessionUser {
    return this.auth.me(user);
  }

  /** Who a set-password link is for (the page shows the email). */
  @Get('token')
  checkToken(@Query('token') token = '') {
    return this.auth.checkToken(token);
  }

  /** Invite or reset link + new password. Signs the user in. */
  @Post('set-password')
  @HttpCode(200)
  async setPassword(
    @Body(new ZodPipe(SetPasswordBody)) body: SetPasswordBody,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<SessionUser> {
    const token = await this.auth.setPassword(body.token, body.password, meta(req));
    return this.startSession(token, reply);
  }

  @Post('forgot-password')
  @HttpCode(204)
  async forgotPassword(@Body(new ZodPipe(ForgotPasswordBody)) body: ForgotPasswordBody) {
    await this.auth.forgotPassword(body.email);
  }

  @Post('change-password')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  async changePassword(
    @Body(new ZodPipe(ChangePasswordBody)) body: ChangePasswordBody,
    @CurrentUser() user: AuthUser,
    @Req() req: FastifyRequest,
  ) {
    await this.auth.changePassword(user, body.current, body.password, req.cookies[SESSION_COOKIE]);
  }

  private async startSession(token: string, reply: FastifyReply): Promise<SessionUser> {
    this.sessions.setCookie(reply, token);
    const userId = await this.sessions.resolve(token);
    const user = userId ? await this.principals.load(userId) : null;
    if (!user) throw apiError('unauthenticated', 'Please sign in.');
    return this.auth.me(user);
  }
}
