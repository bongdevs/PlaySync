import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';

import { DatabaseProbe } from '../src/health/database.probe.js';
import { HealthController } from '../src/health/health.controller.js';
import { HealthService } from '../src/health/health.service.js';
import { ValkeyProbe } from '../src/health/valkey.probe.js';

describe('health endpoint', () => {
  let app: INestApplication | undefined;

  afterEach(async () => {
    await app?.close();
  });

  it('reports healthy dependencies', async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        HealthService,
        { provide: DatabaseProbe, useValue: { ping: () => Promise.resolve() } },
        { provide: ValkeyProbe, useValue: { ping: () => Promise.resolve() } },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();

    const response = await request(app.getHttpServer() as Parameters<typeof request>[0])
      .get('/health')
      .expect(200);

    expect(response.body).toMatchObject({
      service: 'playsync-api',
      status: 'ok',
      dependencies: {
        database: { status: 'up' },
        valkey: { status: 'up' },
      },
    });
  });

  it('keeps liveness independent from infrastructure readiness', async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        HealthService,
        {
          provide: DatabaseProbe,
          useValue: { ping: () => Promise.reject(new Error('down')) },
        },
        { provide: ValkeyProbe, useValue: { ping: () => Promise.resolve() } },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();

    await request(app.getHttpServer() as Parameters<typeof request>[0])
      .get('/health/live')
      .expect(200);
    await request(app.getHttpServer() as Parameters<typeof request>[0])
      .get('/health')
      .expect(503);
  });
});
