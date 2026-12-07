import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';

import { CreateUserBody, UpdateUserBody } from '@adp/diagram-model';

import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser, type AuthUser } from '../auth/current-user';
import { ZodPipe } from '../common/zod.pipe';

import { UsersService } from './users.service';

const Id = new ParseUUIDPipe({ version: undefined });

/** /api/users — admins only. No delete: users are disabled, because history points to them. */
@Controller('users')
@UseGuards(AuthGuard)
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('directory')
  directory() {
    return this.users.directory();
  }

  @Get()
  list(@CurrentUser() admin: AuthUser) {
    return this.users.list(admin);
  }

  @Post()
  create(@Body(new ZodPipe(CreateUserBody)) body: CreateUserBody, @CurrentUser() admin: AuthUser) {
    return this.users.create(body, admin);
  }

  @Patch(':id')
  update(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(UpdateUserBody)) body: UpdateUserBody,
    @CurrentUser() admin: AuthUser,
  ) {
    return this.users.update(id, body, admin);
  }

  @Post(':id/disable')
  @HttpCode(200)
  disable(@Param('id', Id) id: string, @CurrentUser() admin: AuthUser) {
    return this.users.disable(id, admin);
  }

  @Post(':id/enable')
  @HttpCode(200)
  enable(@Param('id', Id) id: string, @CurrentUser() admin: AuthUser) {
    return this.users.enable(id, admin);
  }

  /** Invite link (no password yet) or password reset link. Returned in the response when no mail server is set up. */
  @Post(':id/send-link')
  @HttpCode(200)
  sendLink(@Param('id', Id) id: string, @CurrentUser() admin: AuthUser) {
    return this.users.sendLink(id, admin);
  }
}
