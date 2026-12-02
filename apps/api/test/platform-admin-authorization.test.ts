import { Controller, Get, UseGuards } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AuthenticatedRequest } from '../src/common/request.js';
import { DatabaseService } from '../src/database/database.service.js';
import { PlatformAdminGuard } from '../src/entitlements/platform-admin.guard.js';

class SignedInOrganizationAdminGuard {
  canActivate(context: { switchToHttp(): { getRequest(): AuthenticatedRequest } }) {
    context.switchToHttp().getRequest().principal = {
      userId: '11111111-1111-4111-8111-111111111111',
      sessionId: '22222222-2222-4222-8222-222222222222',
    };
    return true;
  }
}

@Controller('test-super-admin')
class SuperAdminBoundaryController {
  @Get()
  @UseGuards(SignedInOrganizationAdminGuard, PlatformAdminGuard)
  show() {
    return { protected: true };
  }
}

describe('platform administrator authorization', () => {
  let app: INestApplication | undefined;

  afterEach(async () => {
    await app?.close();
  });

  async function createApp(platformAdmin: boolean) {
    const moduleRef = await Test.createTestingModule({
      controllers: [SuperAdminBoundaryController],
      providers: [
        SignedInOrganizationAdminGuard,
        PlatformAdminGuard,
        {
          provide: DatabaseService,
          useValue: {
            user: {
              findFirst: vi.fn().mockResolvedValue(platformAdmin ? { id: 'admin' } : null),
            },
          },
        },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  }

  it('denies an organization admin who is not a platform administrator', async () => {
    await createApp(false);
    await request(app!.getHttpServer() as Parameters<typeof request>[0])
      .get('/test-super-admin')
      .expect(403)
      .expect(({ body }) => expect(body).toMatchObject({ code: 'PLATFORM_ADMIN_REQUIRED' }));
  });

  it('allows a separately authorized platform administrator', async () => {
    await createApp(true);
    await request(app!.getHttpServer() as Parameters<typeof request>[0])
      .get('/test-super-admin')
      .expect(200)
      .expect({ protected: true });
  });
});
