import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { getApiConfig } from '@playsync/config';
import { Prisma } from '@playsync/database';
import { createHash, randomUUID } from 'node:crypto';

import { DatabaseService } from '../database/database.service.js';
import { StorageProvider } from '../infrastructure/storage.provider.js';
import { OrganizationService } from '../organizations/organization.service.js';
import { OverlayConnectionRegistry } from '../overlays/overlay-connection.registry.js';
import { EntitlementService } from '../entitlements/entitlement.service.js';
import { FeatureGuardService } from '../entitlements/feature-guard.service.js';
import { matchesDeclaredFileType } from '../security/file-signature.js';
import type {
  CreateTournamentInput,
  TournamentAssignmentInput,
  UpdateTournamentInput,
} from './tournament.schemas.js';
import {
  canTransitionTournament,
  isReservedTournamentSlug,
  PUBLIC_TOURNAMENT_PROJECTION,
} from './tournament.rules.js';

type AssetKind = 'logo' | 'cover' | 'rules' | 'sponsor';
type TournamentDataInput = {
  [Key in keyof CreateTournamentInput]?: CreateTournamentInput[Key] | undefined;
};

@Injectable()
export class TournamentService {
  private readonly config = getApiConfig();

  constructor(
    private readonly database: DatabaseService,
    private readonly storage: StorageProvider,
    private readonly organizations: OrganizationService,
    private readonly entitlements: EntitlementService,
    private readonly featureGuard: FeatureGuardService,
    private readonly overlayConnections: OverlayConnectionRegistry,
  ) {}

  sports() {
    return this.database.sport.findMany({
      where: { status: 'ACTIVE' },
      select: { id: true, code: true, name: true, nameBn: true },
      orderBy: { name: 'asc' },
    });
  }

  venues(organizationId: string) {
    return this.database.venue.findMany({
      where: { organizationId, deletedAt: null },
      select: { id: true, name: true, city: true },
      orderBy: { name: 'asc' },
    });
  }

  list(organizationId: string, status?: string) {
    return this.database.tournament.findMany({
      where: {
        organizationId,
        deletedAt: null,
        ...(status ? { status: status as never } : {}),
      },
      select: this.privateProjection(),
      orderBy: { updatedAt: 'desc' },
    });
  }

  async get(organizationId: string, tournamentId: string) {
    const tournament = await this.database.tournament.findFirst({
      where: { id: tournamentId, organizationId, deletedAt: null },
      select: {
        ...this.privateProjection(),
        setting: true,
        assignments: {
          where: { deletedAt: null },
          select: {
            id: true,
            type: true,
            team: { select: { id: true, name: true } },
            member: {
              select: {
                id: true,
                user: { select: { id: true, displayName: true, email: true } },
              },
            },
          },
        },
      },
    });
    if (!tournament) throw this.notFound();
    return tournament;
  }

  async create(actorUserId: string, organizationId: string, input: CreateTournamentInput) {
    this.validateSlug(input.slug);
    this.validateDates(input);
    const sport = await this.database.sport.findFirst({
      where: { code: input.sportCode, status: 'ACTIVE' },
    });
    if (!sport)
      throw new BadRequestException({ code: 'SPORT_INVALID', message: 'Choose an active sport.' });
    await this.validateVenue(organizationId, input.defaultVenueId);
    try {
      return await this.database.$transaction(async (tx) => {
        const tournament = await tx.tournament.create({
          data: {
            ...this.tournamentData(input),
            organizationId,
            sportId: sport.id,
            name: input.name,
            slug: input.slug,
          },
          select: this.privateProjection(),
        });
        await tx.tournamentSetting.create({
          data: {
            organizationId,
            tournamentId: tournament.id,
            registrationOpen: false,
            branding: input.publicSettings,
          },
        });
        await this.entitlements.grantInitial(tx, organizationId, tournament.id, actorUserId);
        await tx.auditLog.create({
          data: this.auditData(
            organizationId,
            actorUserId,
            'tournament.created',
            tournament.id,
            null,
            {
              name: tournament.name,
              slug: tournament.slug,
              sportCode: sport.code,
            },
          ),
        });
        return tournament;
      });
    } catch (error) {
      this.handleUnique(error);
    }
  }

  async update(
    actorUserId: string,
    organizationId: string,
    tournamentId: string,
    input: UpdateTournamentInput,
  ) {
    const current = await this.required(organizationId, tournamentId);
    if (current.status === 'ARCHIVED') {
      throw new ConflictException({
        code: 'TOURNAMENT_ARCHIVED',
        message: 'Archived tournaments cannot be edited.',
      });
    }
    if (current.status === 'COMPLETED') {
      await this.organizations.assertPermissions(actorUserId, organizationId, [
        'tournaments.manage_completed',
      ]);
    }
    if (input.slug) this.validateSlug(input.slug);
    const sponsorLogoIds = (input.sponsorInfo ?? []).flatMap((sponsor) =>
      sponsor.logoFileId ? [sponsor.logoFileId] : [],
    );
    if (sponsorLogoIds.length) {
      const owned = await this.database.fileAsset.count({
        where: { id: { in: sponsorLogoIds }, organizationId, deletedAt: null },
      });
      if (owned !== new Set(sponsorLogoIds).size) {
        throw new BadRequestException({
          code: 'SPONSOR_LOGO_INVALID',
          message: 'Upload the sponsor logo again, then save.',
        });
      }
    }
    if (input.sponsorInfo && input.sponsorInfo.length > 1) {
      await this.featureGuard.assertFeature(tournamentId, 'sponsor_rotation');
    }
    this.validateDates({ ...current, ...input });
    await this.validateVenue(organizationId, input.defaultVenueId);
    if (input.sportCode && input.sportCode !== current.sport.code) {
      const started = await this.database.match.count({
        where: {
          organizationId,
          tournamentId,
          deletedAt: null,
          OR: [
            { startedAt: { not: null } },
            { status: { in: ['LIVE', 'PAUSED', 'COMPLETED', 'FINAL'] } },
          ],
        },
      });
      if (started > 0) {
        throw new ConflictException({
          code: 'SPORT_LOCKED',
          message: 'Sport cannot change after the first match starts.',
        });
      }
    }
    const sport = input.sportCode
      ? await this.database.sport.findFirst({ where: { code: input.sportCode, status: 'ACTIVE' } })
      : null;
    if (input.sportCode && !sport) throw new BadRequestException('Choose an active sport.');
    try {
      return await this.database.$transaction(async (tx) => {
        const updated = await tx.tournament.update({
          where: { id: tournamentId },
          data: {
            ...this.tournamentData(input),
            ...(sport ? { sportId: sport.id } : {}),
          },
          select: this.privateProjection(),
        });
        await tx.auditLog.create({
          data: this.auditData(
            organizationId,
            actorUserId,
            'tournament.updated',
            tournamentId,
            { name: current.name, slug: current.slug, status: current.status },
            input,
          ),
        });
        return updated;
      });
    } catch (error) {
      this.handleUnique(error);
    }
  }

  async delete(actorUserId: string, organizationId: string, tournamentId: string) {
    const tournament = await this.required(organizationId, tournamentId);
    const activeOverlays = await this.database.overlayAccess.findMany({
      where: { organizationId, tournamentId, enabled: true },
      select: { id: true },
    });
    const deletedAt = new Date();
    await this.database.$transaction(async (tx) => {
      await Promise.all([
        tx.tournamentAssignment.updateMany({
          where: { organizationId, tournamentId, deletedAt: null },
          data: { deletedAt },
        }),
        tx.tournamentTeamRegistration.updateMany({
          where: { organizationId, tournamentId, deletedAt: null },
          data: { deletedAt },
        }),
        tx.teamRoster.updateMany({
          where: { organizationId, tournamentId, deletedAt: null },
          data: { deletedAt },
        }),
        tx.match.updateMany({
          where: { organizationId, tournamentId, deletedAt: null },
          data: { deletedAt },
        }),
        tx.overlayAccess.updateMany({
          where: { organizationId, tournamentId, enabled: true },
          data: { enabled: false, revokedAt: deletedAt },
        }),
      ]);
      await tx.tournament.update({
        where: { id: tournamentId },
        data: { deletedAt, visibility: 'PRIVATE' },
      });
      await tx.auditLog.create({
        data: this.auditData(
          organizationId,
          actorUserId,
          'tournament.deleted',
          tournamentId,
          { name: tournament.name, status: tournament.status, visibility: tournament.visibility },
          { deletedAt, deletionMode: 'SOFT' },
        ),
      });
    });
    for (const overlay of activeOverlays) this.overlayConnections.revoke(overlay.id);
    return { deleted: true };
  }

  async duplicate(
    actorUserId: string,
    organizationId: string,
    tournamentId: string,
    input: { name: string; slug: string },
  ) {
    this.validateSlug(input.slug);
    const source = await this.database.tournament.findFirst({
      where: { id: tournamentId, organizationId, deletedAt: null },
      include: { setting: true },
    });
    if (!source) throw this.notFound();
    if (source.status !== 'DRAFT') {
      throw new ConflictException({
        code: 'DRAFT_REQUIRED',
        message: 'Only a draft tournament can be duplicated.',
      });
    }
    try {
      return await this.database.$transaction(async (tx) => {
        const duplicate = await tx.tournament.create({
          data: {
            organizationId,
            sportId: source.sportId,
            name: input.name,
            slug: input.slug,
            description: source.description,
            organizerName: source.organizerName,
            visibility: 'PRIVATE',
            locale: source.locale,
            timezone: source.timezone,
            countryCode: source.countryCode,
            city: source.city,
            defaultVenueId: source.defaultVenueId,
            startsAt: source.startsAt,
            endsAt: source.endsAt,
            registrationOpensAt: source.registrationOpensAt,
            registrationClosesAt: source.registrationClosesAt,
            publicContactEmail: source.publicContactEmail,
            publicContactPhone: source.publicContactPhone,
            publicWebsiteUrl: source.publicWebsiteUrl,
            sponsorInfo: source.sponsorInfo as Prisma.InputJsonValue,
            publicSettings: source.publicSettings as Prisma.InputJsonValue,
          },
          select: this.privateProjection(),
        });
        await tx.tournamentSetting.create({
          data: {
            organizationId,
            tournamentId: duplicate.id,
            registrationOpen: false,
            allowPublicRoster: source.setting?.allowPublicRoster ?? true,
            allowLiveScore: source.setting?.allowLiveScore ?? true,
            rules: (source.setting?.rules ?? {}) as Prisma.InputJsonValue,
            branding: (source.setting?.branding ?? {}) as Prisma.InputJsonValue,
          },
        });
        await tx.auditLog.create({
          data: this.auditData(
            organizationId,
            actorUserId,
            'tournament.duplicated',
            duplicate.id,
            null,
            {
              sourceTournamentId: source.id,
            },
          ),
        });
        return duplicate;
      });
    } catch (error) {
      this.handleUnique(error);
    }
  }

  async publish(actorUserId: string, organizationId: string, tournamentId: string) {
    const tournament = await this.required(organizationId, tournamentId);
    if (tournament.status !== 'DRAFT') {
      throw new ConflictException({
        code: 'DRAFT_REQUIRED',
        message: 'Only a draft can be published.',
      });
    }
    if (!tournament.startsAt || !tournament.endsAt) {
      throw new BadRequestException({
        code: 'DATES_REQUIRED',
        message: 'Start and end dates are required before publishing.',
      });
    }
    const now = new Date();
    const registration =
      tournament.registrationOpensAt &&
      tournament.registrationOpensAt <= now &&
      tournament.registrationClosesAt &&
      tournament.registrationClosesAt > now;
    return this.setStatus(
      actorUserId,
      organizationId,
      tournament,
      registration ? 'REGISTRATION' : 'SCHEDULED',
      { publishedAt: now },
      'tournament.published',
    );
  }

  async transition(
    actorUserId: string,
    organizationId: string,
    tournamentId: string,
    target: string,
  ) {
    const tournament = await this.required(organizationId, tournamentId);
    if (!canTransitionTournament(tournament.status, target)) {
      throw new ConflictException({
        code: 'STATUS_TRANSITION_INVALID',
        message: `Cannot move a tournament from ${tournament.status} to ${target}.`,
      });
    }
    return this.setStatus(
      actorUserId,
      organizationId,
      tournament,
      target,
      {},
      'tournament.status_changed',
    );
  }

  async archive(actorUserId: string, organizationId: string, tournamentId: string) {
    return this.transition(actorUserId, organizationId, tournamentId, 'ARCHIVED');
  }

  async assign(
    actorUserId: string,
    organizationId: string,
    tournamentId: string,
    input: TournamentAssignmentInput,
  ) {
    await this.required(organizationId, tournamentId);
    const member = await this.database.organizationMember.findFirst({
      where: {
        id: input.organizationMemberId,
        organizationId,
        status: 'ACTIVE',
        deletedAt: null,
      },
    });
    if (!member)
      throw new BadRequestException({
        code: 'MEMBER_INVALID',
        message: 'Choose an active member.',
      });
    if (input.teamId) {
      const team = await this.database.team.findFirst({
        where: { id: input.teamId, organizationId, deletedAt: null },
        select: { id: true },
      });
      if (!team)
        throw new BadRequestException({
          code: 'TEAM_INVALID',
          message: 'Choose a team from this organization.',
        });
    }
    const existingAssignment = await this.database.tournamentAssignment.findFirst({
      where: {
        tournamentId,
        organizationMemberId: input.organizationMemberId,
        deletedAt: null,
      },
      select: { id: true },
    });
    if (!existingAssignment) {
      const assignedMembers = await this.database.tournamentAssignment.findMany({
        where: { tournamentId, deletedAt: null },
        distinct: ['organizationMemberId'],
        select: { organizationMemberId: true },
      });
      await this.featureGuard.assertCapacity(tournamentId, 'max_members', assignedMembers.length);
    }
    const assignment = await this.database.tournamentAssignment.upsert({
      where: {
        tournamentId_organizationMemberId_type: {
          tournamentId,
          organizationMemberId: input.organizationMemberId,
          type: input.type,
        },
      },
      create: { organizationId, tournamentId, ...input, teamId: input.teamId ?? null },
      update: { deletedAt: null, teamId: input.teamId ?? null },
    });
    await this.audit(organizationId, actorUserId, 'tournament.assignment_added', tournamentId, {
      assignmentId: assignment.id,
      ...input,
    });
    return assignment;
  }

  async unassign(
    actorUserId: string,
    organizationId: string,
    tournamentId: string,
    assignmentId: string,
  ) {
    const result = await this.database.tournamentAssignment.updateMany({
      where: { id: assignmentId, tournamentId, organizationId, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    if (!result.count) throw this.notFound();
    await this.audit(organizationId, actorUserId, 'tournament.assignment_removed', tournamentId, {
      assignmentId,
    });
    return { removed: true };
  }

  async upload(
    actorUserId: string,
    organizationId: string,
    tournamentId: string,
    kind: AssetKind,
    file: Express.Multer.File | undefined,
  ) {
    if (kind !== 'rules') await this.featureGuard.assertFeature(tournamentId, 'custom_branding');
    if (!file) throw new BadRequestException({ code: 'FILE_REQUIRED', message: 'Choose a file.' });
    const tournament = await this.required(organizationId, tournamentId);
    if (tournament.status === 'ARCHIVED') {
      throw new ConflictException({
        code: 'TOURNAMENT_LOCKED',
        message: 'This tournament cannot accept uploads.',
      });
    }
    if (tournament.status === 'COMPLETED') {
      await this.organizations.assertPermissions(actorUserId, organizationId, [
        'tournaments.manage_completed',
      ]);
    }
    const allowed =
      kind === 'rules'
        ? new Map([['application/pdf', 'pdf']])
        : new Map([
            ['image/jpeg', 'jpg'],
            ['image/png', 'png'],
            ['image/webp', 'webp'],
          ]);
    const extension = allowed.get(file.mimetype);
    if (!extension) {
      throw new BadRequestException({
        code: 'FILE_TYPE_INVALID',
        message: kind === 'rules' ? 'Rules must be a PDF.' : 'Use a JPG, PNG, or WebP image.',
      });
    }
    if (!matchesDeclaredFileType(file.buffer, file.mimetype)) {
      throw new BadRequestException({
        code: 'FILE_CONTENT_INVALID',
        message: 'The file contents do not match the declared file type.',
      });
    }
    if (file.size > this.config.auth.maxUploadBytes) {
      throw new BadRequestException({
        code: 'FILE_TOO_LARGE',
        message: 'The file exceeds the upload limit.',
      });
    }
    const key = `${organizationId}/${tournamentId}/${randomUUID()}-${kind}.${extension}`;
    await this.storage.put(key, file.buffer, file.mimetype);
    const checksum = createHash('sha256').update(file.buffer).digest('hex');
    let asset;
    try {
      asset = await this.database.$transaction(async (tx) => {
        const created = await tx.fileAsset.create({
          data: {
            organizationId,
            tournamentId,
            uploadedById: actorUserId,
            storageDriver: this.config.storage.driver,
            storageKey: key,
            originalName: file.originalname.slice(0, 255),
            contentType: file.mimetype,
            byteSize: file.size,
            checksumSha256: checksum,
            ownerType: 'Tournament',
            ownerId: tournamentId,
            metadata: { kind },
          },
        });
        // A sponsor logo is linked to its sponsor when the tournament is saved.
        const previousId =
          kind === 'sponsor'
            ? null
            : kind === 'logo'
              ? tournament.logoFileId
              : kind === 'cover'
                ? tournament.coverFileId
                : tournament.rulesFileId;
        if (kind !== 'sponsor')
          await tx.tournament.update({
            where: { id: tournamentId },
            data:
              kind === 'logo'
                ? { logoFileId: created.id }
                : kind === 'cover'
                  ? { coverFileId: created.id }
                  : { rulesFileId: created.id },
          });
        if (previousId) {
          await tx.fileAsset.updateMany({
            where: { id: previousId, organizationId, tournamentId },
            data: { deletedAt: new Date() },
          });
        }
        await tx.auditLog.create({
          data: this.auditData(
            organizationId,
            actorUserId,
            `tournament.${kind}_uploaded`,
            tournamentId,
            null,
            { fileAssetId: created.id },
          ),
        });
        return created;
      });
    } catch (error) {
      await this.storage.delete(key);
      throw error;
    }
    return { id: asset.id, url: this.assetUrl(asset.id), contentType: asset.contentType };
  }

  async publicBySlug(slug: string) {
    const tournament = await this.database.tournament.findFirst({
      where: {
        slug,
        deletedAt: null,
        publishedAt: { not: null },
        visibility: { in: ['PUBLIC', 'UNLISTED'] },
        status: { notIn: ['DRAFT', 'ARCHIVED', 'SUSPENDED'] },
      },
      select: this.publicProjection(),
    });
    if (!tournament) throw this.notFound();
    return tournament;
  }

  async slugAvailable(slug: string) {
    if (isReservedTournamentSlug(slug)) return { slug, available: false, reason: 'reserved' };
    const count = await this.database.tournament.count({ where: { slug } });
    return { slug, available: count === 0, reason: count ? 'taken' : null };
  }

  async publicAsset(assetId: string) {
    const asset = await this.database.fileAsset.findFirst({
      where: {
        id: assetId,
        deletedAt: null,
        OR: [
          {
            tournamentLogos: {
              some: {
                publishedAt: { not: null },
                visibility: { in: ['PUBLIC', 'UNLISTED'] },
                status: { notIn: ['DRAFT', 'ARCHIVED', 'SUSPENDED'] },
              },
            },
          },
          {
            tournamentCovers: {
              some: {
                publishedAt: { not: null },
                visibility: { in: ['PUBLIC', 'UNLISTED'] },
                status: { notIn: ['DRAFT', 'ARCHIVED', 'SUSPENDED'] },
              },
            },
          },
          {
            tournamentRules: {
              some: {
                publishedAt: { not: null },
                visibility: { in: ['PUBLIC', 'UNLISTED'] },
                status: { notIn: ['DRAFT', 'ARCHIVED', 'SUSPENDED'] },
              },
            },
          },
        ],
      },
    });
    if (!asset) throw this.notFound();
    return { asset, data: await this.storage.get(asset.storageKey) };
  }

  private validateSlug(slug: string) {
    if (isReservedTournamentSlug(slug)) {
      throw new BadRequestException({
        code: 'SLUG_RESERVED',
        message: 'That public slug is reserved.',
      });
    }
  }

  private validateDates(value: {
    startsAt?: Date | null | undefined;
    endsAt?: Date | null | undefined;
    registrationOpensAt?: Date | null | undefined;
    registrationClosesAt?: Date | null | undefined;
  }) {
    if (value.startsAt && value.endsAt && value.endsAt < value.startsAt) {
      throw new BadRequestException({
        code: 'DATE_ORDER_INVALID',
        message: 'End date must be after start date.',
      });
    }
    if (
      value.registrationOpensAt &&
      value.registrationClosesAt &&
      value.registrationClosesAt < value.registrationOpensAt
    ) {
      throw new BadRequestException({
        code: 'REGISTRATION_DATE_ORDER_INVALID',
        message: 'Registration closing must be after opening.',
      });
    }
  }

  private async validateVenue(organizationId: string, venueId?: string | null) {
    if (!venueId) return;
    const venue = await this.database.venue.findFirst({
      where: { id: venueId, organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!venue)
      throw new BadRequestException({
        code: 'VENUE_INVALID',
        message: 'Choose a venue in this organization.',
      });
  }

  private tournamentData(input: TournamentDataInput) {
    const nullable = <T>(value: T | '' | null | undefined) =>
      value === '' || value === undefined ? null : value;
    return {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.slug !== undefined ? { slug: input.slug } : {}),
      ...(input.description !== undefined ? { description: nullable(input.description) } : {}),
      ...(input.organizerName !== undefined
        ? { organizerName: nullable(input.organizerName) }
        : {}),
      ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
      ...(input.countryCode !== undefined ? { countryCode: input.countryCode } : {}),
      ...(input.city !== undefined ? { city: nullable(input.city) } : {}),
      ...(input.defaultVenueId !== undefined
        ? { defaultVenueId: nullable(input.defaultVenueId) }
        : {}),
      ...(input.startsAt !== undefined ? { startsAt: input.startsAt } : {}),
      ...(input.endsAt !== undefined ? { endsAt: input.endsAt } : {}),
      ...(input.registrationOpensAt !== undefined
        ? { registrationOpensAt: input.registrationOpensAt }
        : {}),
      ...(input.registrationClosesAt !== undefined
        ? { registrationClosesAt: input.registrationClosesAt }
        : {}),
      ...(input.visibility !== undefined ? { visibility: input.visibility } : {}),
      ...(input.locale !== undefined ? { locale: input.locale } : {}),
      ...(input.publicContactEmail !== undefined
        ? { publicContactEmail: nullable(input.publicContactEmail) }
        : {}),
      ...(input.publicContactPhone !== undefined
        ? { publicContactPhone: nullable(input.publicContactPhone) }
        : {}),
      ...(input.publicWebsiteUrl !== undefined
        ? { publicWebsiteUrl: nullable(input.publicWebsiteUrl) }
        : {}),
      ...(input.sponsorInfo !== undefined ? { sponsorInfo: input.sponsorInfo } : {}),
      ...(input.publicSettings !== undefined ? { publicSettings: input.publicSettings } : {}),
    };
  }

  private required(organizationId: string, tournamentId: string) {
    return this.database.tournament
      .findFirst({
        where: { id: tournamentId, organizationId, deletedAt: null },
        include: { sport: { select: { id: true, code: true, name: true } } },
      })
      .then((value) => {
        if (!value) throw this.notFound();
        return value;
      });
  }

  private async setStatus(
    actorUserId: string,
    organizationId: string,
    current: Awaited<ReturnType<TournamentService['required']>>,
    status: string,
    extra: { publishedAt?: Date },
    action: string,
  ) {
    return this.database.$transaction(async (tx) => {
      const updated = await tx.tournament.update({
        where: { id: current.id },
        data: { status: status as never, ...extra },
        select: this.privateProjection(),
      });
      await tx.tournamentSetting.update({
        where: { tournamentId: current.id },
        data: { registrationOpen: status === 'REGISTRATION' },
      });
      await tx.auditLog.create({
        data: this.auditData(
          organizationId,
          actorUserId,
          action,
          current.id,
          { status: current.status },
          { status },
        ),
      });
      return updated;
    });
  }

  private privateProjection() {
    return {
      id: true,
      organizationId: true,
      name: true,
      slug: true,
      description: true,
      organizerName: true,
      status: true,
      visibility: true,
      locale: true,
      timezone: true,
      countryCode: true,
      city: true,
      defaultVenueId: true,
      startsAt: true,
      endsAt: true,
      registrationOpensAt: true,
      registrationClosesAt: true,
      publicContactEmail: true,
      publicContactPhone: true,
      publicWebsiteUrl: true,
      sponsorInfo: true,
      publicSettings: true,
      publishedAt: true,
      logoFileId: true,
      coverFileId: true,
      rulesFileId: true,
      createdAt: true,
      updatedAt: true,
      sport: { select: { id: true, code: true, name: true, nameBn: true } },
      defaultVenue: { select: { id: true, name: true, city: true } },
    } as const;
  }

  private publicProjection() {
    return PUBLIC_TOURNAMENT_PROJECTION;
  }

  private assetUrl(id: string) {
    return `${this.config.storage.publicBaseUrl.replace(/\/$/, '')}/${id}`;
  }

  private auditData(
    organizationId: string,
    actorUserId: string,
    action: string,
    entityId: string,
    before: object | null,
    after: object,
  ) {
    return {
      organizationId,
      actorUserId,
      actorType: 'USER' as const,
      action,
      entityType: 'Tournament',
      entityId,
      ...(before ? { before } : {}),
      after,
    };
  }

  private audit(
    organizationId: string,
    actorUserId: string,
    action: string,
    tournamentId: string,
    after: object,
  ) {
    return this.database.auditLog.create({
      data: this.auditData(organizationId, actorUserId, action, tournamentId, null, after),
    });
  }

  private handleUnique(error: unknown): never {
    if ((error as { code?: string }).code === 'P2002') {
      throw new ConflictException({
        code: 'SLUG_TAKEN',
        message: 'That public slug is already in use.',
      });
    }
    throw error;
  }

  private notFound() {
    return new NotFoundException({
      code: 'TOURNAMENT_NOT_FOUND',
      message: 'Tournament not found.',
    });
  }
}
