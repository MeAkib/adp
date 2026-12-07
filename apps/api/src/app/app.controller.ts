import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service';

@Controller('health')
export class AppController {
  constructor(private readonly appService: AppService) {}

  /** GET /api/health — liveness, for Docker health checks. */
  @Get()
  health() {
    return this.appService.health();
  }

  /** GET /api/health/ready — readiness: is the database reachable? */
  @Get('ready')
  ready() {
    return this.appService.ready();
  }
}
