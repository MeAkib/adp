import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';

import {
  CreateDiagramBody,
  MoveDiagramBody,
  RestoreBody,
  ReturnBody,
  SaveDraftBody,
  SubmitBody,
} from '@adp/diagram-model';

import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser, type AuthUser } from '../auth/current-user';
import { ZodPipe } from '../common/zod.pipe';

import { DiagramsQuery } from './diagrams.query';
import { DiagramsService } from './diagrams.service';

const Id = new ParseUUIDPipe({ version: undefined });

/**
 * /api/diagrams — the diagram workflow as commands (POST …/edit, …/submit, …/approve),
 * not "PUT the whole record". The server decides what is allowed; see DiagramsService.
 * Everything is scoped to the user's locations: outside them a diagram is "not found".
 */
@Controller('diagrams')
@UseGuards(AuthGuard)
export class DiagramsController {
  constructor(
    private readonly diagrams: DiagramsService,
    private readonly query: DiagramsQuery,
  ) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.query.list(user);
  }

  @Post()
  create(@Body(new ZodPipe(CreateDiagramBody)) body: CreateDiagramBody, @CurrentUser() user: AuthUser) {
    return this.diagrams.create(body, user);
  }

  /** Link targets for the editor: `?ids=a,b`. Out-of-scope diagrams come back with `accessible: false`. */
  @Get('refs')
  refs(@Query('ids') ids = '', @CurrentUser() user: AuthUser) {
    return this.query.refs(ids.split(',').filter(Boolean), user);
  }

  @Get(':id')
  get(@Param('id', Id) id: string, @CurrentUser() user: AuthUser) {
    return this.query.get(id, user);
  }

  @Get(':id/links')
  links(@Param('id', Id) id: string, @CurrentUser() user: AuthUser) {
    return this.query.links(id, user);
  }

  @Get(':id/versions/:version')
  version(@Param('id', Id) id: string, @Param('version', ParseIntPipe) version: number, @CurrentUser() user: AuthUser) {
    return this.query.versionOf(id, version, user);
  }

  @Get(':id/versions/:version/restore-check')
  restoreCheck(
    @Param('id', Id) id: string,
    @Param('version', ParseIntPipe) version: number,
    @CurrentUser() user: AuthUser,
  ) {
    return this.query.restoreCheck(id, version, user);
  }

  @Post(':id/edit')
  @HttpCode(200)
  startEdit(@Param('id', Id) id: string, @CurrentUser() user: AuthUser) {
    return this.diagrams.startEdit(id, user);
  }

  @Put(':id/draft')
  saveDraft(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(SaveDraftBody)) body: SaveDraftBody,
    @CurrentUser() user: AuthUser,
  ) {
    return this.diagrams.saveDraft(id, body, user);
  }

  @Delete(':id/draft')
  discard(@Param('id', Id) id: string, @CurrentUser() user: AuthUser) {
    return this.diagrams.discardDraft(id, user);
  }

  @Post(':id/submit')
  @HttpCode(200)
  submit(@Param('id', Id) id: string, @Body(new ZodPipe(SubmitBody)) body: SubmitBody, @CurrentUser() user: AuthUser) {
    return this.diagrams.submit(id, body.note, user);
  }

  @Post(':id/withdraw')
  @HttpCode(200)
  withdraw(@Param('id', Id) id: string, @CurrentUser() user: AuthUser) {
    return this.diagrams.withdraw(id, user);
  }

  @Post(':id/approve')
  @HttpCode(200)
  approve(@Param('id', Id) id: string, @CurrentUser() user: AuthUser) {
    return this.diagrams.approve(id, user);
  }

  @Post(':id/return')
  @HttpCode(200)
  returnChange(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(ReturnBody)) body: ReturnBody,
    @CurrentUser() user: AuthUser,
  ) {
    return this.diagrams.returnChange(id, body.comment, user);
  }

  @Post(':id/restore')
  @HttpCode(200)
  restore(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(RestoreBody)) body: RestoreBody,
    @CurrentUser() user: AuthUser,
  ) {
    return this.diagrams.restore(id, body.version, user);
  }

  // ------------------------------------------------------------ admin

  @Post(':id/unlock')
  @HttpCode(200)
  unlock(@Param('id', Id) id: string, @CurrentUser() user: AuthUser) {
    return this.diagrams.forceUnlock(id, user);
  }

  @Post(':id/move')
  @HttpCode(200)
  move(
    @Param('id', Id) id: string,
    @Body(new ZodPipe(MoveDiagramBody)) body: MoveDiagramBody,
    @CurrentUser() user: AuthUser,
  ) {
    return this.diagrams.move(id, body.locationId, user);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', Id) id: string, @Query('force') force: string | undefined, @CurrentUser() user: AuthUser) {
    await this.diagrams.remove(id, user, force === 'true');
  }
}
