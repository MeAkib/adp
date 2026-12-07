import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';

import { CreateLocationBody, UpdateLocationBody } from '@adp/diagram-model';

import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser, type AuthUser } from '../auth/current-user';
import { ZodPipe } from '../common/zod.pipe';

import { LocationsService } from './locations.service';

const Id = new ParseUUIDPipe({ version: undefined });

/** /api/locations — the location tree (everyone reads; admins change their part). */
@Controller('locations')
@UseGuards(AuthGuard)
export class LocationsController {
  constructor(private readonly locations: LocationsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.locations.list(user);
  }

  @Post()
  create(@Body(new ZodPipe(CreateLocationBody)) body: CreateLocationBody, @CurrentUser() user: AuthUser) {
    return this.locations.create(body, user);
  }

  @Get(':id/move-preview')
  movePreview(@Param('id', Id) id: string, @Query('parentId', Id) parentId: string, @CurrentUser() user: AuthUser) {
    return this.locations.movePreview(id, parentId, user);
  }

  @Patch(':id')
  update(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(UpdateLocationBody)) body: UpdateLocationBody,
    @CurrentUser() user: AuthUser,
  ) {
    return this.locations.update(id, body, user);
  }

  @Delete(':id')
  remove(@Param('id', Id) id: string, @CurrentUser() user: AuthUser) {
    return this.locations.remove(id, user);
  }
}
