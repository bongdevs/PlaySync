import { ForbiddenException, Inject, Injectable, SetMetadata } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { CSRF_COOKIE } from './cookie.service.js';

const SKIP_CSRF_KEY = 'playsync_skip_csrf';

/**
 * Exempts a route from the double-submit CSRF check. Only for routes that are authorized by a
 * token in the request itself (never by cookies), such as RFC 8058 one-click unsubscribe.
 */
export const SkipCsrf = () => SetMetadata(SKIP_CSRF_KEY, true);

@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return true;
    if (
      this.reflector.getAllAndOverride<boolean>(SKIP_CSRF_KEY, [
        context.getHandler(),
        context.getClass(),
      ])
    )
      return true;
    const cookie = request.cookies?.[CSRF_COOKIE] as string | undefined;
    const header = request.header('x-csrf-token');
    if (!cookie || !header || cookie !== header) {
      throw new ForbiddenException({
        code: 'CSRF_TOKEN_INVALID',
        message: 'Refresh the page and try again.',
      });
    }
    return true;
  }
}
