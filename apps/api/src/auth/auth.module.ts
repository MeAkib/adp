import { Global, Module } from '@nestjs/common';

import { MailService } from '../mail/mail.service';

import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { PrincipalService } from './principal.service';
import { SessionService } from './session.service';
import { TokensService } from './tokens.service';

/** Sign-in, sessions and the guard. Global so every feature module can use AuthGuard and MailService. */
@Global()
@Module({
  controllers: [AuthController],
  providers: [AuthGuard, AuthService, PrincipalService, SessionService, TokensService, MailService],
  exports: [AuthGuard, PrincipalService, SessionService, TokensService, MailService],
})
export class AuthModule {}
