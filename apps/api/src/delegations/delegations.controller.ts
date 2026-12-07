import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';

import { CreateDelegationBody } from '@adp/diagram-model';

import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser, type AuthUser } from '../auth/current-user';
import { ZodPipe } from '../common/zod.pipe';

import { DelegationsService } from './delegations.service';

/** /api/delegations — leave cover. */
@Controller('delegations')
@UseGuards(AuthGuard)
export class DelegationsController {
  constructor(private readonly delegations: DelegationsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.delegations.list(user);
  }

  @Post()
  create(@Body(new ZodPipe(CreateDelegationBody)) body: CreateDelegationBody, @CurrentUser() user: AuthUser) {
    return this.delegations.create(body, user);
  }

  @Delete(':id')
  revoke(@Param('id', new ParseUUIDPipe({ version: undefined })) id: string, @CurrentUser() user: AuthUser) {
    return this.delegations.revoke(id, user);
  }
}
