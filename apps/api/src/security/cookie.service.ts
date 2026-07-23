import { Injectable } from '@nestjs/common';
import { getApiConfig } from '@playsync/config';
import type { Response } from 'express';

export const ACCESS_COOKIE = 'playsync_access';
export const REFRESH_COOKIE = 'playsync_refresh';
export const CSRF_COOKIE = 'playsync_csrf';
export const ACTIVE_ORGANIZATION_COOKIE = 'playsync_organization';

@Injectable()
export class CookieService {
  private readonly config = getApiConfig();
  private base(httpOnly: boolean) {
    return {
      httpOnly,
      secure: this.config.auth.cookieSecure,
      sameSite: this.config.auth.cookieSameSite,
      path: '/',
    } as const;
  }

  setAuth(response: Response, access: string, refresh: string): void {
    response.cookie(ACCESS_COOKIE, access, {
      ...this.base(true),
      maxAge: this.config.auth.accessTokenTtlSeconds * 1000,
    });
    response.cookie(REFRESH_COOKIE, refresh, {
      ...this.base(true),
      maxAge: this.config.auth.refreshTokenTtlDays * 86_400_000,
    });
  }

  setCsrf(response: Response, token: string): void {
    response.cookie(CSRF_COOKIE, token, { ...this.base(false), maxAge: 86_400_000 });
  }

  setActiveOrganization(response: Response, id: string): void {
    response.cookie(ACTIVE_ORGANIZATION_COOKIE, id, {
      ...this.base(true),
      maxAge: this.config.auth.refreshTokenTtlDays * 86_400_000,
    });
  }

  clearAuth(response: Response): void {
    response.clearCookie(ACCESS_COOKIE, this.base(true));
    response.clearCookie(REFRESH_COOKIE, this.base(true));
    response.clearCookie(ACTIVE_ORGANIZATION_COOKIE, this.base(true));
  }
}
