import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { getApiConfig } from '@playsync/config';

import { DatabaseService } from '../database/database.service.js';
import { MailProvider } from '../infrastructure/mail.provider.js';
import { CryptoService } from '../security/crypto.service.js';

@Injectable()
export class OrganizationService {
  private readonly config = getApiConfig();

  constructor(
    private readonly database: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly mail: MailProvider,
  ) {}

  async assertPermissions(userId: string, organizationId: string, required: string[]) {
    const membership = await this.database.organizationMember.findFirst({
      where: {
        userId,
        organizationId,
        status: 'ACTIVE',
        deletedAt: null,
        organization: { status: 'ACTIVE', deletedAt: null },
      },
      include: {
        roles: {
          include: { role: { include: { permissions: { include: { permission: true } } } } },
        },
      },
    });
    if (!membership) {
      throw new NotFoundException({
        code: 'ORGANIZATION_NOT_FOUND',
        message: 'Organization not found.',
      });
    }
    const granted = new Set(
      membership.roles.flatMap(({ role }) =>
        role.permissions.map(({ permission }) => permission.code),
      ),
    );
    if (required.some((permission) => !granted.has(permission))) {
      throw new ForbiddenException({
        code: 'PERMISSION_DENIED',
        message: 'You do not have permission to perform this action.',
      });
    }
    return membership;
  }

  /** Organizations where the user may score, and whether that covers every match or only assignments. */
  async scoringScopes(userId: string) {
    const memberships = await this.database.organizationMember.findMany({
      where: {
        userId,
        status: 'ACTIVE',
        deletedAt: null,
        organization: { status: 'ACTIVE', deletedAt: null },
      },
      select: {
        id: true,
        organizationId: true,
        roles: {
          select: {
            role: {
              select: { permissions: { select: { permission: { select: { code: true } } } } },
            },
          },
        },
      },
    });
    return memberships.flatMap((membership) => {
      const granted = new Set(
        membership.roles.flatMap(({ role }) =>
          role.permissions.map(({ permission }) => permission.code),
        ),
      );
      if (!granted.has('matches.score')) return [];
      return [
        {
          memberId: membership.id,
          organizationId: membership.organizationId,
          scope: granted.has('fixtures.manage') ? ('all' as const) : ('assigned' as const),
        },
      ];
    });
  }

  /**
   * Scoring authorization. Members who manage fixtures may score any match in the organization;
   * members holding only `matches.score` (the SCORER role) must be assigned as scorer to the
   * match or to its tournament.
   */
  async assertCanScoreMatch(
    userId: string,
    organizationId: string,
    tournamentId: string,
    matchId: string,
  ) {
    const membership = await this.assertPermissions(userId, organizationId, ['matches.score']);
    const granted = new Set(
      membership.roles.flatMap(({ role }) =>
        role.permissions.map(({ permission }) => permission.code),
      ),
    );
    if (granted.has('fixtures.manage')) return membership;
    const assigned = await this.database.match.count({
      where: {
        id: matchId,
        organizationId,
        tournamentId,
        deletedAt: null,
        OR: [
          {
            assignments: {
              some: { organizationMemberId: membership.id, type: 'SCORER', deletedAt: null },
            },
          },
          {
            tournament: {
              assignments: {
                some: { organizationMemberId: membership.id, type: 'SCORER', deletedAt: null },
              },
            },
          },
        ],
      },
    });
    if (!assigned) {
      throw new ForbiddenException({
        code: 'SCORER_NOT_ASSIGNED',
        message: 'You are not assigned to score this match.',
      });
    }
    return membership;
  }

  async create(
    userId: string,
    input: { name: string; slug: string; locale: 'en' | 'bn'; timezone: string },
  ) {
    const owner = await this.role('OWNER');
    try {
      return await this.database.$transaction(async (tx) => {
        const organization = await tx.organization.create({ data: input });
        const member = await tx.organizationMember.create({
          data: { organizationId: organization.id, userId },
        });
        await tx.organizationMemberRole.create({
          data: { organizationMemberId: member.id, roleId: owner.id },
        });
        await tx.auditLog.create({
          data: {
            organizationId: organization.id,
            actorUserId: userId,
            actorType: 'USER',
            action: 'organization.created',
            entityType: 'Organization',
            entityId: organization.id,
            after: { name: organization.name, slug: organization.slug },
          },
        });
        return organization;
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') {
        throw new ConflictException({
          code: 'SLUG_TAKEN',
          message: 'That organization URL is already in use.',
        });
      }
      throw error;
    }
  }

  async update(
    userId: string,
    organizationId: string,
    input: {
      name?: string | undefined;
      locale?: 'en' | 'bn' | undefined;
      timezone?: string | undefined;
    },
  ) {
    const before = await this.database.organization.findFirstOrThrow({
      where: { id: organizationId, deletedAt: null },
    });
    return this.database.$transaction(async (tx) => {
      const data = {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.locale !== undefined ? { locale: input.locale } : {}),
        ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
      };
      const updated = await tx.organization.update({ where: { id: organizationId }, data });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId: userId,
          actorType: 'USER',
          action: 'organization.updated',
          entityType: 'Organization',
          entityId: organizationId,
          before: { name: before.name, locale: before.locale, timezone: before.timezone },
          after: input,
        },
      });
      return updated;
    });
  }

  listMembers(organizationId: string) {
    return this.database.organizationMember.findMany({
      where: { organizationId, status: 'ACTIVE', deletedAt: null },
      select: {
        id: true,
        joinedAt: true,
        user: { select: { id: true, email: true, displayName: true } },
        roles: { select: { role: { select: { code: true, name: true } } } },
      },
      orderBy: { joinedAt: 'asc' },
    });
  }

  async invite(
    actorUserId: string,
    organizationId: string,
    input: { email: string; roleCode: string },
  ) {
    const role = await this.role(input.roleCode);
    const organization = await this.database.organization.findUniqueOrThrow({
      where: { id: organizationId },
    });
    if (input.roleCode === 'OWNER') {
      const actor = await this.memberRoleCodes(actorUserId, organizationId);
      if (!actor.includes('OWNER')) {
        throw new ForbiddenException({
          code: 'OWNER_REQUIRED',
          message: 'Only an owner can invite another owner.',
        });
      }
    }
    const existingMember = await this.database.organizationMember.findFirst({
      where: { organizationId, user: { email: input.email }, status: 'ACTIVE', deletedAt: null },
    });
    if (existingMember) {
      throw new ConflictException({
        code: 'ALREADY_MEMBER',
        message: 'That user is already a member.',
      });
    }
    const rawToken = this.crypto.randomToken();
    let invitation;
    try {
      invitation = await this.database.organizationInvitation.create({
        data: {
          organizationId,
          email: input.email,
          roleId: role.id,
          tokenHash: this.crypto.hashToken(rawToken),
          invitedById: actorUserId,
          expiresAt: new Date(Date.now() + this.config.auth.invitationTtlDays * 86_400_000),
        },
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') {
        throw new ConflictException({
          code: 'INVITATION_PENDING',
          message: 'A pending invitation already exists for that email.',
        });
      }
      throw error;
    }
    const link = new URL('/invitations/accept', this.config.webUrl);
    link.searchParams.set('token', rawToken);
    await this.mail.send({
      to: input.email,
      subject: `Join ${organization.name} on PlaySync`,
      text: `Accept your invitation: ${link.toString()}`,
      html: `<p>You were invited to ${organization.name}.</p><p><a href="${link.toString()}">Review invitation</a></p>`,
    });
    await this.audit(
      organizationId,
      actorUserId,
      'member.invited',
      'OrganizationInvitation',
      invitation.id,
    );
    return { id: invitation.id, email: invitation.email, expiresAt: invitation.expiresAt };
  }

  async respond(userId: string, rawToken: string, accept: boolean) {
    const invitation = await this.database.organizationInvitation.findUnique({
      where: { tokenHash: this.crypto.hashToken(rawToken) },
      include: { role: true, organization: true },
    });
    const user = await this.database.user.findUniqueOrThrow({ where: { id: userId } });
    if (
      !invitation ||
      invitation.status !== 'PENDING' ||
      invitation.expiresAt <= new Date() ||
      invitation.email.toLowerCase() !== user.email.toLowerCase()
    ) {
      throw new BadRequestException({
        code: 'INVITATION_INVALID',
        message: 'This invitation is invalid, expired, or belongs to another account.',
      });
    }
    if (!accept) {
      await this.database.organizationInvitation.update({
        where: { id: invitation.id },
        data: { status: 'REJECTED', rejectedAt: new Date() },
      });
      await this.audit(
        invitation.organizationId,
        userId,
        'member.invitation_rejected',
        'OrganizationInvitation',
        invitation.id,
      );
      return { accepted: false };
    }
    if (!invitation.roleId) throw new BadRequestException('Invitation has no role.');
    await this.database.$transaction(async (tx) => {
      const member = await tx.organizationMember.upsert({
        where: {
          organizationId_userId: { organizationId: invitation.organizationId, userId },
        },
        create: { organizationId: invitation.organizationId, userId },
        update: { status: 'ACTIVE', deletedAt: null, joinedAt: new Date() },
      });
      await tx.organizationMemberRole.deleteMany({ where: { organizationMemberId: member.id } });
      await tx.organizationMemberRole.create({
        data: { organizationMemberId: member.id, roleId: invitation.roleId! },
      });
      await tx.organizationInvitation.update({
        where: { id: invitation.id },
        data: { status: 'ACCEPTED', acceptedAt: new Date(), acceptedById: userId },
      });
    });
    await this.audit(
      invitation.organizationId,
      userId,
      'member.invitation_accepted',
      'OrganizationInvitation',
      invitation.id,
    );
    return { accepted: true, organization: invitation.organization };
  }

  async removeMember(actorUserId: string, organizationId: string, memberId: string) {
    await this.assertOwnerMutationAllowed(actorUserId, organizationId, memberId);
    await this.ensureOwnerInvariant(organizationId, memberId, undefined);
    const result = await this.database.organizationMember.updateMany({
      where: { id: memberId, organizationId, status: 'ACTIVE', deletedAt: null },
      data: { status: 'LEFT', deletedAt: new Date() },
    });
    if (!result.count) throw new NotFoundException('Member not found.');
    await this.audit(organizationId, actorUserId, 'member.removed', 'OrganizationMember', memberId);
    return { removed: true };
  }

  async changeRole(
    actorUserId: string,
    organizationId: string,
    memberId: string,
    roleCode: string,
  ) {
    const newRole = await this.role(roleCode);
    await this.assertOwnerMutationAllowed(actorUserId, organizationId, memberId);
    if (roleCode === 'OWNER') {
      const actorRoles = await this.memberRoleCodes(actorUserId, organizationId);
      if (!actorRoles.includes('OWNER'))
        throw new ForbiddenException('Only an owner can add an owner.');
    }
    await this.ensureOwnerInvariant(organizationId, memberId, roleCode);
    const member = await this.database.organizationMember.findFirst({
      where: { id: memberId, organizationId, status: 'ACTIVE', deletedAt: null },
    });
    if (!member) throw new NotFoundException('Member not found.');
    await this.database.$transaction([
      this.database.organizationMemberRole.deleteMany({
        where: { organizationMemberId: memberId },
      }),
      this.database.organizationMemberRole.create({
        data: { organizationMemberId: memberId, roleId: newRole.id },
      }),
    ]);
    await this.audit(
      organizationId,
      actorUserId,
      'member.role_changed',
      'OrganizationMember',
      memberId,
    );
    return { changed: true, roleCode };
  }

  /**
   * Hands ownership to another active member in one transaction: the target becomes the sole
   * OWNER-role holder of the pair and the current owner becomes ADMIN. Requires the actor's
   * password so a hijacked session cannot silently give the organization away.
   */
  async transferOwnership(
    actorUserId: string,
    organizationId: string,
    targetMemberId: string,
    password: string,
  ) {
    await this.requireOwner(actorUserId, organizationId);
    const actor = await this.database.organizationMember.findFirstOrThrow({
      where: { userId: actorUserId, organizationId, status: 'ACTIVE', deletedAt: null },
      select: { id: true, user: { select: { passwordHash: true } } },
    });
    if (actor.id === targetMemberId) {
      throw new BadRequestException({
        code: 'OWNERSHIP_TRANSFER_SELF',
        message: 'Choose another member to receive ownership.',
      });
    }
    if (
      !actor.user.passwordHash ||
      !(await this.crypto.verifyPassword(password, actor.user.passwordHash))
    ) {
      throw new ForbiddenException({
        code: 'REAUTHENTICATION_FAILED',
        message: 'The password is incorrect.',
      });
    }
    const target = await this.database.organizationMember.findFirst({
      where: {
        id: targetMemberId,
        organizationId,
        status: 'ACTIVE',
        deletedAt: null,
        user: { deletedAt: null },
      },
      select: { id: true },
    });
    if (!target) throw new NotFoundException('Member not found.');
    const [ownerRole, adminRole] = await Promise.all([this.role('OWNER'), this.role('ADMIN')]);
    await this.database.$transaction([
      this.database.organizationMemberRole.deleteMany({
        where: { organizationMemberId: { in: [target.id, actor.id] } },
      }),
      this.database.organizationMemberRole.createMany({
        data: [
          { organizationMemberId: target.id, roleId: ownerRole.id },
          { organizationMemberId: actor.id, roleId: adminRole.id },
        ],
      }),
    ]);
    await this.audit(
      organizationId,
      actorUserId,
      'organization.ownership_transferred',
      'OrganizationMember',
      target.id,
    );
    return { transferred: true, newOwnerMemberId: target.id };
  }

  async canSwitch(userId: string, organizationId: string): Promise<void> {
    await this.assertPermissions(userId, organizationId, ['organization.read']);
  }

  async exportData(actorUserId: string, organizationId: string) {
    await this.requireOwner(actorUserId, organizationId);
    const [
      organization,
      members,
      tournaments,
      teams,
      players,
      matches,
      events,
      snapshots,
      files,
      audit,
    ] = await Promise.all([
      this.database.organization.findUniqueOrThrow({ where: { id: organizationId } }),
      this.database.organizationMember.findMany({
        where: { organizationId },
        include: {
          user: { select: { id: true, email: true, displayName: true } },
          roles: { include: { role: true } },
        },
      }),
      this.database.tournament.findMany({ where: { organizationId } }),
      this.database.team.findMany({ where: { organizationId } }),
      this.database.player.findMany({ where: { organizationId } }),
      this.database.match.findMany({ where: { organizationId } }),
      this.database.matchEvent.findMany({
        where: { organizationId },
        orderBy: { createdAt: 'asc' },
      }),
      this.database.matchSnapshot.findMany({
        where: { organizationId },
        orderBy: { sequence: 'asc' },
      }),
      this.database.fileAsset.findMany({ where: { organizationId } }),
      this.database.auditLog.findMany({ where: { organizationId }, orderBy: { createdAt: 'asc' } }),
    ]);
    await this.audit(
      organizationId,
      actorUserId,
      'organization.data_exported',
      'Organization',
      organizationId,
    );
    return this.jsonSafe({
      format: 'playsync-organization-export-v1',
      generatedAt: new Date().toISOString(),
      organization,
      members,
      tournaments,
      teams,
      players,
      matches,
      matchEvents: events,
      matchSnapshots: snapshots,
      fileAssets: files,
      auditLogs: audit,
    });
  }

  async requestDeletion(actorUserId: string, organizationId: string) {
    await this.requireOwner(actorUserId, organizationId);
    const now = new Date();
    const scheduledFor = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    await this.database.$transaction([
      this.database.organization.update({
        where: { id: organizationId },
        data: { deletionRequestedAt: now, deletionScheduledFor: scheduledFor },
      }),
      this.database.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          actorType: 'USER',
          action: 'organization.deletion_requested',
          entityType: 'Organization',
          entityId: organizationId,
          after: { scheduledFor: scheduledFor.toISOString(), recoveryDays: 7 },
        },
      }),
    ]);
    return { scheduledFor, recoveryDays: 7 };
  }

  async cancelDeletion(actorUserId: string, organizationId: string) {
    await this.requireOwner(actorUserId, organizationId);
    const result = await this.database.organization.updateMany({
      where: { id: organizationId, deletionScheduledFor: { gt: new Date() }, deletedAt: null },
      data: { deletionRequestedAt: null, deletionScheduledFor: null },
    });
    if (!result.count)
      throw new ConflictException({
        code: 'DELETION_NOT_RECOVERABLE',
        message: 'No recoverable deletion request exists.',
      });
    await this.audit(
      organizationId,
      actorUserId,
      'organization.deletion_cancelled',
      'Organization',
      organizationId,
    );
    return { cancelled: true };
  }

  private async requireOwner(userId: string, organizationId: string) {
    const roles = await this.memberRoleCodes(userId, organizationId);
    if (!roles.includes('OWNER'))
      throw new ForbiddenException({
        code: 'OWNER_REQUIRED',
        message: 'Only an organization owner can perform this action.',
      });
  }

  private jsonSafe<T>(value: T): T {
    return JSON.parse(
      JSON.stringify(value, (_key, item: unknown) =>
        typeof item === 'bigint' ? item.toString() : item,
      ),
    ) as T;
  }

  private async ensureOwnerInvariant(organizationId: string, memberId: string, nextRole?: string) {
    const roles = await this.memberRoleCodesByMember(memberId, organizationId);
    if (!roles.includes('OWNER') || nextRole === 'OWNER') return;
    const ownerRole = await this.role('OWNER');
    const owners = await this.database.organizationMember.count({
      where: {
        organizationId,
        status: 'ACTIVE',
        deletedAt: null,
        roles: { some: { roleId: ownerRole.id } },
      },
    });
    if (owners <= 1) {
      throw new ConflictException({
        code: 'FINAL_OWNER_REQUIRED',
        message: 'Transfer ownership before removing or changing the final owner.',
      });
    }
  }

  private async assertOwnerMutationAllowed(
    actorUserId: string,
    organizationId: string,
    targetMemberId: string,
  ) {
    const targetRoles = await this.memberRoleCodesByMember(targetMemberId, organizationId);
    if (!targetRoles.includes('OWNER')) return;
    const actorRoles = await this.memberRoleCodes(actorUserId, organizationId);
    if (!actorRoles.includes('OWNER')) {
      throw new ForbiddenException({
        code: 'OWNER_REQUIRED',
        message: 'Only an owner can remove or change another owner.',
      });
    }
  }

  private role(code: string) {
    return this.database.role.findFirstOrThrow({
      where: { organizationId: null, code, isSystem: true, deletedAt: null },
    });
  }

  private async memberRoleCodes(userId: string, organizationId: string) {
    const member = await this.database.organizationMember.findFirstOrThrow({
      where: { userId, organizationId, status: 'ACTIVE', deletedAt: null },
      select: { roles: { select: { role: { select: { code: true } } } } },
    });
    return member.roles.map(({ role }) => role.code);
  }

  private async memberRoleCodesByMember(memberId: string, organizationId: string) {
    const member = await this.database.organizationMember.findFirstOrThrow({
      where: { id: memberId, organizationId, status: 'ACTIVE', deletedAt: null },
      select: { roles: { select: { role: { select: { code: true } } } } },
    });
    return member.roles.map(({ role }) => role.code);
  }

  private async audit(
    organizationId: string,
    actorUserId: string,
    action: string,
    entityType: string,
    entityId: string,
  ) {
    await this.database.auditLog.create({
      data: { organizationId, actorUserId, actorType: 'USER', action, entityType, entityId },
    });
  }
}
