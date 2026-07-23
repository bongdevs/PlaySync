import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { AuthenticatedRequest } from '../common/request.js';
import { DatabaseService } from '../database/database.service.js';
import { ACCESS_COOKIE } from './cookie.service.js';
import { TokenService } from './token.service.js';

@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly tokens: TokenService,
    private readonly database: DatabaseService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const bearer = request.header('authorization')?.match(/^Bearer (.+)$/i)?.[1];
    const cookie = request.cookies?.[ACCESS_COOKIE] as string | undefined;
    const principal = await this.tokens.verifyAccessToken(bearer ?? cookie ?? '');
    const session = await this.database.userSession.findFirst({
      where: {
        id: principal.sessionId,
        userId: principal.userId,
        status: 'ACTIVE',
        expiresAt: { gt: new Date() },
        user: { status: 'ACTIVE', deletedAt: null },
      },
      select: { id: true },
    });
    if (!session) {
      throw new UnauthorizedException({ code: 'INVALID_SESSION', message: 'Sign in again.' });
    }
    (request as AuthenticatedRequest).principal = principal;
    return true;
  }
}
