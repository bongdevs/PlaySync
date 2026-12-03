import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { z } from 'zod';

import type { AuthenticatedRequest } from '../common/request.js';
import { parseInput } from '../common/validation.js';
import { AccessGuard } from '../security/access.guard.js';
import {
  ACTIVE_ORGANIZATION_COOKIE,
  CookieService,
  CSRF_COOKIE,
  REFRESH_COOKIE,
} from '../security/cookie.service.js';
import { CryptoService } from '../security/crypto.service.js';
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  tokenSchema,
} from './auth.schemas.js';
import { AuthService } from './auth.service.js';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly cookies: CookieService,
    private readonly crypto: CryptoService,
  ) {}

  @Get('csrf')
  csrf(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    // Reuse the browser's current token: the dashboard, scorer and other tabs share this cookie,
    // so issuing a new one on every page load would invalidate the token every other tab holds.
    const current = request.cookies?.[CSRF_COOKIE] as unknown;
    const token =
      typeof current === 'string' && /^[A-Za-z0-9_-]{43}$/.test(current)
        ? current
        : this.crypto.randomToken();
    this.cookies.setCsrf(response, token);
    return { csrfToken: token };
  }

  @Post('register')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  register(@Body() body: unknown) {
    return this.auth.register(parseInput(registerSchema, body));
  }

  @Post('verify-email')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  verifyEmail(@Body() body: unknown) {
    return this.auth.verifyEmail(parseInput(tokenSchema, body).token);
  }

  @Post('login')
  @HttpCode(200)
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  async login(
    @Body() body: unknown,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.auth.login(parseInput(loginSchema, body), this.auth.client(request));
    this.cookies.setAuth(response, result.accessToken, result.refreshToken);
    return { authenticated: true };
  }

  @Post('refresh')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async refresh(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const rawToken = request.cookies?.[REFRESH_COOKIE] as string | undefined;
    const result = await this.auth.refresh(rawToken ?? '', this.auth.client(request));
    this.cookies.setAuth(response, result.accessToken, result.refreshToken);
    return { refreshed: true };
  }

  @Post('forgot-password')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  forgotPassword(@Body() body: unknown) {
    return this.auth.forgotPassword(parseInput(forgotPasswordSchema, body).email);
  }

  @Post('reset-password')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  resetPassword(@Body() body: unknown) {
    const input = parseInput(resetPasswordSchema, body);
    return this.auth.resetPassword(input.token, input.password);
  }

  @Post('logout')
  @HttpCode(200)
  @UseGuards(AccessGuard)
  async logout(
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.auth.revokeSession(request.principal.userId, request.principal.sessionId);
    this.cookies.clearAuth(response);
    return { authenticated: false };
  }

  @Get('me')
  @UseGuards(AccessGuard)
  me(@Req() request: AuthenticatedRequest) {
    const organizationId = request.cookies?.[ACTIVE_ORGANIZATION_COOKIE] as string | undefined;
    return this.auth.currentUser(request.principal.userId, organizationId);
  }

  @Get('sessions')
  @UseGuards(AccessGuard)
  sessions(@Req() request: AuthenticatedRequest) {
    return this.auth.listSessions(request.principal.userId, request.principal.sessionId);
  }

  @Delete('sessions/:sessionId')
  @UseGuards(AccessGuard)
  async revoke(
    @Param('sessionId') sessionId: string,
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const id = parseInput(z.uuid(), sessionId);
    const result = await this.auth.revokeSession(request.principal.userId, id);
    if (id === request.principal.sessionId) this.cookies.clearAuth(response);
    return result;
  }

  @Post('sessions/revoke-others')
  @HttpCode(200)
  @UseGuards(AccessGuard)
  revokeOthers(@Req() request: AuthenticatedRequest) {
    return this.auth.revokeOtherSessions(request.principal.userId, request.principal.sessionId);
  }
}
