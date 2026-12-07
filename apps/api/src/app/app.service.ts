import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { DB, type Db } from '../db/db.tokens';

@Injectable()
export class AppService {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** Liveness: the process is up. No DB call, so a DB outage does not restart the container. */
  health(): { status: 'ok'; time: string } {
    return { status: 'ok', time: new Date().toISOString() };
  }

  /** Readiness: the API can serve requests (DB reachable). 503 if not. */
  async ready(): Promise<{ status: 'ok'; db: 'up'; time: string }> {
    try {
      await this.db.execute(sql`select 1`);
    } catch {
      throw new ServiceUnavailableException({ status: 'error', db: 'down' });
    }
    return { status: 'ok', db: 'up', time: new Date().toISOString() };
  }
}
