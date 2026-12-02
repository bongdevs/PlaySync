import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { AuthenticatedRequest } from '../common/request.js';
import { DatabaseService } from '../database/database.service.js';

@Injectable()
export class PlatformAdminGuard implements CanActivate {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = await this.database.user.findFirst({
      where: {
        id: request.principal.userId,
        isPlatformAdmin: true,
        status: 'ACTIVE',
        deletedAt: null,
      },
      select: { id: true },
    });
    if (!user)
      throw new ForbiddenException({
        code: 'PLATFORM_ADMIN_REQUIRED',
        message: 'Platform administrator access is required.',
      });
    return true;
  }
}
