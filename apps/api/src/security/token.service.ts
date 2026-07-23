import { Injectable, UnauthorizedException } from '@nestjs/common';
import { getApiConfig } from '@playsync/config';
import { jwtVerify, SignJWT } from 'jose';
import type { AuthPrincipal } from '../common/request.js';

@Injectable()
export class TokenService {
  private readonly config = getApiConfig();
  private readonly key = new TextEncoder().encode(this.config.auth.tokenSecret);

  async signAccessToken(principal: AuthPrincipal): Promise<string> {
    return new SignJWT({ sid: principal.sessionId })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(principal.userId)
      .setIssuer('playsync-api')
      .setAudience('playsync-web')
      .setIssuedAt()
      .setExpirationTime(`${this.config.auth.accessTokenTtlSeconds}s`)
      .sign(this.key);
  }

  async verifyAccessToken(token: string): Promise<AuthPrincipal> {
    try {
      const { payload } = await jwtVerify(token, this.key, {
        issuer: 'playsync-api',
        audience: 'playsync-web',
      });
      if (!payload.sub || typeof payload.sid !== 'string') throw new Error('claims');
      return { userId: payload.sub, sessionId: payload.sid };
    } catch {
      throw new UnauthorizedException({ code: 'INVALID_SESSION', message: 'Sign in again.' });
    }
  }
}
