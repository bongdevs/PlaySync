import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { getApiConfig } from '@playsync/config';
import type { Request } from 'express';

import { DatabaseService } from '../database/database.service.js';
import { MailProvider } from '../infrastructure/mail.provider.js';
import { CryptoService } from '../security/crypto.service.js';
import { TokenService } from '../security/token.service.js';

type ClientContext = { ipAddress?: string; userAgent?: string };

@Injectable()
export class AuthService {
  private readonly config = getApiConfig();

  constructor(
    private readonly database: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly tokens: TokenService,
    private readonly mail: MailProvider,
  ) {}

  client(request: Request): ClientContext {
    const userAgent = request.header('user-agent')?.slice(0, 512);
    return {
      ...(request.ip ? { ipAddress: request.ip } : {}),
      ...(userAgent ? { userAgent } : {}),
    };
  }

  async register(input: {
    email: string;
    password: string;
    displayName: string;
    locale: 'en' | 'bn';
  }): Promise<{ message: string }> {
    const existing = await this.database.user.findFirst({
      where: { email: input.email, deletedAt: null },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException({
        code: 'EMAIL_ALREADY_REGISTERED',
        message: 'An account with that email already exists.',
      });
    }
    const rawToken = this.crypto.randomToken();
    const user = await this.database.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email: input.email,
          passwordHash: await this.crypto.hashPassword(input.password),
          displayName: input.displayName,
          locale: input.locale,
          status: 'PENDING',
        },
      });
      await tx.emailVerificationToken.create({
        data: {
          userId: created.id,
          tokenHash: this.crypto.hashToken(rawToken),
          expiresAt: this.afterHours(this.config.auth.emailVerificationTtlHours),
        },
      });
      await tx.auditLog.create({
        data: {
          organizationId: null,
          actorUserId: created.id,
          actorType: 'USER',
          action: 'auth.registered',
          entityType: 'User',
          entityId: created.id,
        },
      });
      return created;
    });
    const link = new URL('/auth/verify-email', this.config.webUrl);
    link.searchParams.set('token', rawToken);
    await this.mail.send({
      to: user.email,
      subject: 'Verify your PlaySync email',
      text: `Verify your email: ${link.toString()}`,
      html: `<p>Welcome to PlaySync.</p><p><a href="${link.toString()}">Verify your email</a></p>`,
    });
    return { message: 'Check your email to verify your account.' };
  }

  async verifyEmail(rawToken: string): Promise<{ message: string }> {
    const now = new Date();
    const record = await this.database.emailVerificationToken.findUnique({
      where: { tokenHash: this.crypto.hashToken(rawToken) },
      include: { user: true },
    });
    if (!record || record.consumedAt || record.expiresAt <= now || record.user.deletedAt) {
      throw new UnauthorizedException({
        code: 'TOKEN_INVALID',
        message: 'This verification link is invalid or expired.',
      });
    }
    await this.database.$transaction([
      this.database.emailVerificationToken.update({
        where: { id: record.id },
        data: { consumedAt: now },
      }),
      this.database.user.update({
        where: { id: record.userId },
        data: { emailVerifiedAt: now, status: 'ACTIVE' },
      }),
      this.database.auditLog.create({
        data: {
          organizationId: null,
          actorUserId: record.userId,
          actorType: 'USER',
          action: 'auth.email_verified',
          entityType: 'User',
          entityId: record.userId,
        },
      }),
    ]);
    return { message: 'Email verified. You can now sign in.' };
  }

  async login(
    input: { email: string; password: string },
    context: ClientContext,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    const user = await this.database.user.findFirst({
      where: { email: input.email, deletedAt: null },
    });
    const valid =
      user?.passwordHash && (await this.crypto.verifyPassword(input.password, user.passwordHash));
    if (!user || !valid || user.status !== 'ACTIVE') {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Email or password is incorrect, or the account is not verified.',
      });
    }
    return this.createSession(user.id, context, 'auth.login');
  }

  async refresh(
    rawRefreshToken: string,
    context: ClientContext,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    const now = new Date();
    const old = await this.database.userSession.findUnique({
      where: { tokenHash: this.crypto.hashToken(rawRefreshToken) },
      include: { user: true },
    });
    if (!old || old.status !== 'ACTIVE' || old.expiresAt <= now || old.user.status !== 'ACTIVE') {
      throw new UnauthorizedException({ code: 'INVALID_SESSION', message: 'Sign in again.' });
    }
    const refreshToken = this.crypto.randomToken(48);
    const expiresAt = this.afterDays(this.config.auth.refreshTokenTtlDays);
    const replacement = await this.database.$transaction(async (tx) => {
      const created = await tx.userSession.create({
        data: {
          userId: old.userId,
          tokenHash: this.crypto.hashToken(refreshToken),
          expiresAt,
          ...context,
        },
      });
      const updated = await tx.userSession.updateMany({
        where: { id: old.id, status: 'ACTIVE' },
        data: { status: 'REVOKED', revokedAt: now, replacedBySessionId: created.id },
      });
      if (updated.count !== 1) {
        throw new UnauthorizedException({ code: 'SESSION_REUSED', message: 'Sign in again.' });
      }
      await tx.auditLog.create({
        data: {
          organizationId: null,
          actorUserId: old.userId,
          actorType: 'USER',
          action: 'auth.session_refreshed',
          entityType: 'UserSession',
          entityId: created.id,
        },
      });
      return created;
    });
    return {
      refreshToken,
      accessToken: await this.tokens.signAccessToken({
        userId: old.userId,
        sessionId: replacement.id,
      }),
    };
  }

  async forgotPassword(email: string): Promise<{ message: string }> {
    const generic = { message: 'If that account exists, a reset link has been sent.' };
    const user = await this.database.user.findFirst({
      where: { email, deletedAt: null, status: { in: ['ACTIVE', 'PENDING'] } },
    });
    if (!user) return generic;
    const rawToken = this.crypto.randomToken();
    await this.database.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: this.crypto.hashToken(rawToken),
        expiresAt: this.afterMinutes(this.config.auth.passwordResetTtlMinutes),
      },
    });
    const link = new URL('/auth/reset-password', this.config.webUrl);
    link.searchParams.set('token', rawToken);
    await this.mail.send({
      to: user.email,
      subject: 'Reset your PlaySync password',
      text: `Reset your password: ${link.toString()}`,
      html: `<p><a href="${link.toString()}">Reset your PlaySync password</a></p>`,
    });
    return generic;
  }

  async resetPassword(rawToken: string, password: string): Promise<{ message: string }> {
    const now = new Date();
    const record = await this.database.passwordResetToken.findUnique({
      where: { tokenHash: this.crypto.hashToken(rawToken) },
    });
    if (!record || record.consumedAt || record.expiresAt <= now) {
      throw new UnauthorizedException({
        code: 'TOKEN_INVALID',
        message: 'This password reset link is invalid or expired.',
      });
    }
    await this.database.$transaction([
      this.database.passwordResetToken.update({
        where: { id: record.id },
        data: { consumedAt: now },
      }),
      this.database.user.update({
        where: { id: record.userId },
        data: { passwordHash: await this.crypto.hashPassword(password), status: 'ACTIVE' },
      }),
      this.database.userSession.updateMany({
        where: { userId: record.userId, status: 'ACTIVE' },
        data: { status: 'REVOKED', revokedAt: now },
      }),
      this.database.auditLog.create({
        data: {
          organizationId: null,
          actorUserId: record.userId,
          actorType: 'USER',
          action: 'auth.password_reset',
          entityType: 'User',
          entityId: record.userId,
        },
      }),
    ]);
    return { message: 'Password updated. Sign in with your new password.' };
  }

  async currentUser(userId: string, activeOrganizationId?: string) {
    const user = await this.database.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        displayName: true,
        locale: true,
        emailVerifiedAt: true,
        isPlatformAdmin: true,
        memberships: {
          where: { status: 'ACTIVE', deletedAt: null, organization: { deletedAt: null } },
          select: {
            organization: {
              select: {
                id: true,
                name: true,
                slug: true,
                deletionRequestedAt: true,
                deletionScheduledFor: true,
              },
            },
            roles: { select: { role: { select: { code: true } } } },
          },
        },
      },
    });
    const memberships = user.memberships.map((membership) => ({
      ...membership.organization,
      roles: membership.roles.map(({ role }) => role.code),
    }));
    return {
      ...user,
      memberships,
      activeOrganizationId: memberships.some(({ id }) => id === activeOrganizationId)
        ? activeOrganizationId
        : (memberships[0]?.id ?? null),
    };
  }

  listSessions(userId: string, currentSessionId: string) {
    return this.database.userSession
      .findMany({
        where: { userId },
        select: {
          id: true,
          status: true,
          ipAddress: true,
          userAgent: true,
          createdAt: true,
          lastSeenAt: true,
          expiresAt: true,
        },
        orderBy: { createdAt: 'desc' },
      })
      .then((items) => items.map((item) => ({ ...item, current: item.id === currentSessionId })));
  }

  async revokeSession(userId: string, sessionId: string): Promise<{ revoked: boolean }> {
    const result = await this.database.userSession.updateMany({
      where: { id: sessionId, userId, status: 'ACTIVE' },
      data: { status: 'REVOKED', revokedAt: new Date() },
    });
    if (result.count === 1) {
      await this.database.auditLog.create({
        data: {
          organizationId: null,
          actorUserId: userId,
          actorType: 'USER',
          action: 'auth.session_revoked',
          entityType: 'UserSession',
          entityId: sessionId,
        },
      });
    }
    return { revoked: result.count === 1 };
  }

  async revokeOtherSessions(userId: string, sessionId: string): Promise<{ revoked: number }> {
    const result = await this.database.userSession.updateMany({
      where: { userId, id: { not: sessionId }, status: 'ACTIVE' },
      data: { status: 'REVOKED', revokedAt: new Date() },
    });
    await this.database.auditLog.create({
      data: {
        organizationId: null,
        actorUserId: userId,
        actorType: 'USER',
        action: 'auth.other_sessions_revoked',
        entityType: 'UserSession',
        entityId: sessionId,
        metadata: { revokedCount: result.count },
      },
    });
    return { revoked: result.count };
  }

  private async createSession(userId: string, context: ClientContext, action: string) {
    const refreshToken = this.crypto.randomToken(48);
    const session = await this.database.$transaction(async (tx) => {
      const created = await tx.userSession.create({
        data: {
          userId,
          tokenHash: this.crypto.hashToken(refreshToken),
          expiresAt: this.afterDays(this.config.auth.refreshTokenTtlDays),
          lastSeenAt: new Date(),
          ...context,
        },
      });
      await tx.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } });
      await tx.auditLog.create({
        data: {
          organizationId: null,
          actorUserId: userId,
          actorType: 'USER',
          action,
          entityType: 'UserSession',
          entityId: created.id,
        },
      });
      return created;
    });
    return {
      refreshToken,
      accessToken: await this.tokens.signAccessToken({ userId, sessionId: session.id }),
    };
  }

  private afterMinutes(value: number): Date {
    return new Date(Date.now() + value * 60_000);
  }
  private afterHours(value: number): Date {
    return this.afterMinutes(value * 60);
  }
  private afterDays(value: number): Date {
    return this.afterHours(value * 24);
  }
}
