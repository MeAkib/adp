import { Module } from '@nestjs/common';

import { AssetsModule } from '../assets/assets.module';
import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { ConfigModule } from '../config/config.module';
import { DbModule } from '../db/db.module';
import { DelegationsModule } from '../delegations/delegations.module';
import { DiagramsModule } from '../diagrams/diagrams.module';
import { LocationsModule } from '../locations/locations.module';
import { UsersModule } from '../users/users.module';

import { AppController } from './app.controller';
import { AppService } from './app.service';

@Module({
  imports: [
    ConfigModule,
    DbModule,
    AuthModule,
    DiagramsModule,
    AssetsModule,
    LocationsModule,
    UsersModule,
    DelegationsModule,
    AuditModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
