import { Test } from '@nestjs/testing';
import { ServiceUnavailableException } from '@nestjs/common';
import { DB } from '../db/db.tokens';
import { AppService } from './app.service';

async function setup(execute: jest.Mock) {
  const app = await Test.createTestingModule({
    providers: [AppService, { provide: DB, useValue: { execute } }],
  }).compile();
  return app.get(AppService);
}

describe('AppService', () => {
  it('returns ok with a timestamp', async () => {
    const res = (await setup(jest.fn())).health();
    expect(res.status).toBe('ok');
    expect(Date.parse(res.time)).not.toBeNaN();
  });

  it('is ready when the database answers', async () => {
    const service = await setup(
      jest.fn().mockResolvedValue({ rows: [{ '?column?': 1 }] }),
    );
    await expect(service.ready()).resolves.toMatchObject({
      status: 'ok',
      db: 'up',
    });
  });

  it('is not ready when the database is down', async () => {
    const service = await setup(
      jest.fn().mockRejectedValue(new Error('ECONNREFUSED')),
    );
    await expect(service.ready()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
