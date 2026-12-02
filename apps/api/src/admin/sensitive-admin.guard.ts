import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { AuthenticatedRequest } from '../common/request.js';
import { DatabaseService } from '../database/database.service.js';

const REAUTH_WINDOW_MS = 10 * 60 * 1000;

@Injectable()
export class SensitiveAdminGuard implements CanActivate {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (request.header('x-confirm-action') !== 'CONFIRM') {
      throw new ForbiddenException({
        code: 'ACTION_CONFIRMATION_REQUIRED',
        message: 'Confirm this sensitive action explicitly.',
      });
    }
    const session = await this.database.userSession.findUnique({
      where: { id: request.principal.sessionId },
      select: {
        reauthenticatedAt: true,
        twoFactorVerifiedAt: true,
        user: { select: { platformAdminSecurity: true } },
      },
    });
    const cutoff = new Date(Date.now() - REAUTH_WINDOW_MS);
    if (!session?.reauthenticatedAt || session.reauthenticatedAt < cutoff) {
      throw new ForbiddenException({
        code: 'REAUTHENTICATION_REQUIRED',
        message: 'Re-enter your password before performing this action.',
      });
    }
    if (
      session.user.platformAdminSecurity?.twoFactorEnabled &&
      (!session.twoFactorVerifiedAt || session.twoFactorVerifiedAt < cutoff)
    ) {
      throw new ForbiddenException({
        code: 'TWO_FACTOR_REQUIRED',
        message: 'Complete two-factor verification before performing this action.',
      });
    }
    return true;
  }
}
