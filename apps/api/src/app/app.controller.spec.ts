import { Test, TestingModule } from '@nestjs/testing';
import { DB } from '../db/db.tokens';
import { AppController } from './app.controller';
import { AppService } from './app.service';

describe('AppController', () => {
  let app: TestingModule;

  beforeAll(async () => {
    app = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        AppService,
        { provide: DB, useValue: { execute: jest.fn() } },
      ],
    }).compile();
  });

  it('reports health', () => {
    const controller = app.get<AppController>(AppController);
    expect(controller.health()).toMatchObject({ status: 'ok' });
  });
});
