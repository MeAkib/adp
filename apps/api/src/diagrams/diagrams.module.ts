import { Module } from '@nestjs/common';

import { DiagramNotifyService } from './diagram-notify.service';
import { DiagramsController } from './diagrams.controller';
import { DiagramsQuery } from './diagrams.query';
import { DiagramsService } from './diagrams.service';

@Module({
  controllers: [DiagramsController],
  providers: [DiagramsService, DiagramsQuery, DiagramNotifyService],
})
export class DiagramsModule {}
