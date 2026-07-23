import {
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AuthenticatedRequest } from '../src/common/request.js';
import { OrganizationPolicyGuard } from '../src/organizations/organization-policy.guard.js';
import { OrganizationService } from '../src/organizations/organization.service.js';
import { RequirePermissions } from '../src/organizations/permissions.decorator.js';

class TestAccessGuard {
  canActivate(context: { switchToHttp(): { getRequest(): AuthenticatedRequest } }) {
    context.switchToHttp().getRequest().principal = {
      userId: 'tenant-a-user',
      sessionId: 'session-a',
    };
    return true;
  }
}

@Controller('test-organizations')
class TenantTestController {
  @Get(':organizationId')
  @UseGuards(TestAccessGuard, OrganizationPolicyGuard)
  @RequirePermissions('organization.read')
  show(@Param('organizationId') organizationId: string, @Req() request: AuthenticatedRequest) {
    return { organizationId, userId: request.principal.userId };
  }

  @Get(':organizationId/tournaments')
  @UseGuards(TestAccessGuard, OrganizationPolicyGuard)
  @RequirePermissions('tournaments.manage')
  tournaments(@Param('organizationId') organizationId: string) {
    return { organizationId };
  }

  @Get(':organizationId/teams')
  @UseGuards(TestAccessGuard, OrganizationPolicyGuard)
  @RequirePermissions('participants.manage')
  teams(@Param('organizationId') organizationId: string) {
    return { organizationId };
  }
}

describe('tenant authorization boundary', () => {
  let app: INestApplication | undefined;

  afterEach(async () => {
    await app?.close();
  });

  it('allows a policy-approved organization member', async () => {
    const assertPermissions = vi.fn().mockResolvedValue({});
    const moduleRef = await Test.createTestingModule({
      controllers: [TenantTestController],
      providers: [
        OrganizationPolicyGuard,
        { provide: OrganizationService, useValue: { assertPermissions } },
        TestAccessGuard,
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();

    await request(app.getHttpServer() as Parameters<typeof request>[0])
      .get('/test-organizations/tenant-a')
      .expect(200);
    expect(assertPermissions).toHaveBeenCalledWith('tenant-a-user', 'tenant-a', [
      'organization.read',
    ]);
  });

  it('returns not found for a cross-tenant organization attempt', async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [TenantTestController],
      providers: [
        OrganizationPolicyGuard,
        {
          provide: OrganizationService,
          useValue: {
            assertPermissions: vi
              .fn()
              .mockRejectedValue(new NotFoundException({ code: 'ORGANIZATION_NOT_FOUND' })),
          },
        },
        TestAccessGuard,
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();

    await request(app.getHttpServer() as Parameters<typeof request>[0])
      .get('/test-organizations/tenant-b')
      .expect(404)
      .expect(({ body }) => expect(body).toMatchObject({ code: 'ORGANIZATION_NOT_FOUND' }));
  });

  it('enforces the tournament permission declared by the route', async () => {
    const assertPermissions = vi
      .fn()
      .mockRejectedValue(
        new ForbiddenException({ code: 'PERMISSION_DENIED', message: 'Permission denied.' }),
      );
    const moduleRef = await Test.createTestingModule({
      controllers: [TenantTestController],
      providers: [
        OrganizationPolicyGuard,
        { provide: OrganizationService, useValue: { assertPermissions } },
        TestAccessGuard,
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();

    await request(app.getHttpServer() as Parameters<typeof request>[0])
      .get('/test-organizations/tenant-a/tournaments')
      .expect(403)
      .expect(({ body }) => expect(body).toMatchObject({ code: 'PERMISSION_DENIED' }));
    expect(assertPermissions).toHaveBeenCalledWith('tenant-a-user', 'tenant-a', [
      'tournaments.manage',
    ]);
  });

  it('enforces participant management permission declared by the route', async () => {
    const assertPermissions = vi.fn().mockResolvedValue({});
    const moduleRef = await Test.createTestingModule({
      controllers: [TenantTestController],
      providers: [
        OrganizationPolicyGuard,
        { provide: OrganizationService, useValue: { assertPermissions } },
        TestAccessGuard,
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();

    await request(app.getHttpServer() as Parameters<typeof request>[0])
      .get('/test-organizations/tenant-a/teams')
      .expect(200);
    expect(assertPermissions).toHaveBeenCalledWith('tenant-a-user', 'tenant-a', [
      'participants.manage',
    ]);
  });
});
