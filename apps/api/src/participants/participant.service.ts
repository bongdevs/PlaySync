import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@playsync/database';
import { getApiConfig } from '@playsync/config';
import { createHash, randomUUID } from 'node:crypto';
import { DatabaseService } from '../database/database.service.js';
import { StorageProvider } from '../infrastructure/storage.provider.js';
import { OrganizationService } from '../organizations/organization.service.js';
import { FeatureGuardService } from '../entitlements/feature-guard.service.js';
import { matchesDeclaredFileType } from '../security/file-signature.js';
import { PlayerProfileService } from '../players/player-profile.service.js';
import type {
  ProfileRosterInput,
  ProfileSearchInput,
  OfficialInput,
  PlayerInput,
  RosterInput,
  TeamInput,
  VenueInput,
} from './participant.schemas.js';

type Page = { page: number; pageSize: number; search?: string | undefined };

@Injectable()
export class ParticipantService {
  private readonly config = getApiConfig();

  constructor(
    private readonly database: DatabaseService,
    private readonly organizations: OrganizationService,
    private readonly storage: StorageProvider,
    private readonly entitlements: FeatureGuardService,
    private readonly profiles: PlayerProfileService,
  ) {}

  private notFound() {
    return new NotFoundException({ code: 'RESOURCE_NOT_FOUND', message: 'Resource not found.' });
  }

  private async authorize(userId: string, organizationId: string, write = false) {
    return this.organizations.assertPermissions(userId, organizationId, [
      write ? 'participants.manage' : 'participants.read',
    ]);
  }

  /** Team fields a team manager may change; everything else stays organizer-only. */
  private static readonly TEAM_MANAGER_FIELDS = [
    'shortName',
    'primaryColor',
    'secondaryColor',
    'managerName',
    'managerEmail',
    'managerPhone',
  ] as const;

  /**
   * Resolves write access to a team's participant data. Members with participants.manage have
   * full access; members with rosters.manage_assigned are limited to teams they are assigned to
   * manage (optionally within one tournament). Returns 'full' or 'team'.
   */
  private async teamWriteAccess(
    userId: string,
    organizationId: string,
    teamId: string | null,
    tournamentId?: string,
  ): Promise<'full' | 'team'> {
    const membership = await this.organizations.assertPermissions(userId, organizationId, []);
    const granted = new Set(
      membership.roles.flatMap(({ role }) =>
        role.permissions.map(({ permission }) => permission.code),
      ),
    );
    if (granted.has('participants.manage')) return 'full';
    if (granted.has('rosters.manage_assigned')) {
      const assigned = await this.database.tournamentAssignment.count({
        where: {
          organizationId,
          organizationMemberId: membership.id,
          type: 'TEAM_MANAGER',
          deletedAt: null,
          ...(teamId ? { teamId } : { teamId: { not: null } }),
          ...(tournamentId ? { tournamentId } : {}),
          tournament: { deletedAt: null, status: { notIn: ['ARCHIVED', 'COMPLETED'] } },
        },
      });
      if (assigned) return 'team';
    }
    throw new ForbiddenException({
      code: 'PERMISSION_DENIED',
      message: 'You do not have permission to perform this action.',
    });
  }

  private async page<T>(
    count: () => Promise<number>,
    find: (skip: number, take: number) => Promise<T[]>,
    query: Page,
  ) {
    const skip = (query.page - 1) * query.pageSize;
    const [total, items] = await Promise.all([count(), find(skip, query.pageSize)]);
    return {
      items,
      page: query.page,
      pageSize: query.pageSize,
      total,
      pageCount: Math.ceil(total / query.pageSize),
    };
  }

  async teams(userId: string, organizationId: string, query: Page) {
    await this.authorize(userId, organizationId);
    const where = {
      organizationId,
      deletedAt: null,
      ...(query.search ? { name: { contains: query.search, mode: 'insensitive' as const } } : {}),
    };
    return this.page(
      () => this.database.team.count({ where }),
      (skip, take) =>
        this.database.team.findMany({
          where,
          skip,
          take,
          orderBy: { name: 'asc' },
          include: { _count: { select: { rosters: true, registrations: true } } },
        }),
      query,
    );
  }

  async team(userId: string, organizationId: string, teamId: string) {
    await this.authorize(userId, organizationId);
    const item = await this.database.team.findFirst({
      where: { id: teamId, organizationId, deletedAt: null },
      include: {
        rosters: {
          where: { deletedAt: null },
          include: { player: true },
          orderBy: { jerseyNumber: 'asc' },
        },
        registrations: {
          where: { deletedAt: null },
          include: { tournament: { select: { id: true, name: true, slug: true } } },
        },
        logoFile: { select: { id: true, contentType: true, originalName: true } },
      },
    });
    if (!item) throw this.notFound();
    return item;
  }

  async createTeam(userId: string, organizationId: string, input: TeamInput) {
    await this.authorize(userId, organizationId, true);
    try {
      const team = await this.database.team.create({
        data: { ...(input as Prisma.TeamUncheckedCreateInput), organizationId },
      });
      await this.audit(organizationId, userId, 'team.created', team.id, null, input);
      return team;
    } catch (error) {
      this.unique(error, 'TEAM_SLUG_EXISTS');
    }
  }

  async updateTeam(userId: string, organizationId: string, teamId: string, input: unknown) {
    await this.requiredTeam(organizationId, teamId);
    const access = await this.teamWriteAccess(userId, organizationId, teamId);
    if (access === 'team') {
      const disallowed = Object.keys(input as object).filter(
        (key) => !(ParticipantService.TEAM_MANAGER_FIELDS as readonly string[]).includes(key),
      );
      if (disallowed.length)
        throw new ForbiddenException({
          code: 'TEAM_FIELD_RESTRICTED',
          message: `Team managers cannot change: ${disallowed.join(', ')}.`,
        });
    }
    try {
      const team = await this.database.team.update({
        where: { id: teamId },
        data: input as Prisma.TeamUncheckedUpdateInput,
      });
      await this.audit(organizationId, userId, 'team.updated', teamId, null, input);
      return team;
    } catch (error) {
      this.unique(error, 'TEAM_SLUG_EXISTS');
    }
  }

  async deleteTeam(userId: string, organizationId: string, teamId: string) {
    await this.authorize(userId, organizationId, true);
    await this.requiredTeam(organizationId, teamId);
    await this.database.team.update({ where: { id: teamId }, data: { deletedAt: new Date() } });
    await this.audit(organizationId, userId, 'team.deleted', teamId, null, null);
    return { deleted: true };
  }

  async uploadTeamLogo(
    userId: string,
    organizationId: string,
    teamId: string,
    file: Express.Multer.File | undefined,
  ) {
    await this.authorize(userId, organizationId, true);
    if (!file)
      throw new BadRequestException({ code: 'FILE_REQUIRED', message: 'Choose an image.' });
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype))
      throw new BadRequestException({
        code: 'FILE_TYPE_INVALID',
        message: 'Use a JPG, PNG, or WebP image.',
      });
    if (!matchesDeclaredFileType(file.buffer, file.mimetype))
      throw new BadRequestException({
        code: 'FILE_CONTENT_INVALID',
        message: 'The file contents do not match the declared image type.',
      });
    if (file.size > this.config.auth.maxUploadBytes)
      throw new BadRequestException({
        code: 'FILE_TOO_LARGE',
        message: 'The file exceeds the upload limit.',
      });
    const team = await this.requiredTeam(organizationId, teamId);
    const extension = file.mimetype.split('/')[1] === 'jpeg' ? 'jpg' : file.mimetype.split('/')[1];
    const key = `${organizationId}/teams/${teamId}/${randomUUID()}-logo.${extension}`;
    await this.storage.put(key, file.buffer, file.mimetype);
    try {
      return await this.database.$transaction(async (tx) => {
        const asset = await tx.fileAsset.create({
          data: {
            organizationId,
            uploadedById: userId,
            storageDriver: this.config.storage.driver,
            storageKey: key,
            originalName: file.originalname.slice(0, 255),
            contentType: file.mimetype,
            byteSize: file.size,
            checksumSha256: createHash('sha256').update(file.buffer).digest('hex'),
            ownerType: 'Team',
            ownerId: teamId,
            metadata: { kind: 'team-logo' },
          },
        });
        await tx.team.update({ where: { id: teamId }, data: { logoFileId: asset.id } });
        if (team.logoFileId)
          await tx.fileAsset.updateMany({
            where: { id: team.logoFileId, organizationId },
            data: { deletedAt: new Date() },
          });
        await this.audit(organizationId, userId, 'team.logo_uploaded', teamId, null, {
          fileAssetId: asset.id,
        });
        return { fileAssetId: asset.id };
      });
    } catch (error) {
      await this.storage.delete(key);
      throw error;
    }
  }

  async players(userId: string, organizationId: string, query: Page) {
    await this.authorize(userId, organizationId);
    const term = query.search?.trim();
    // A player ID is the player's UUID, or its first characters as shown in the dashboard
    // (for example "P-bb471dfb"). Prefix matching needs the UUID as text, hence raw SQL.
    const idPrefix = term?.replace(/^p-?/i, '').toLowerCase();
    const idMatches =
      idPrefix && /^[0-9a-f-]{6,36}$/.test(idPrefix)
        ? (
            await this.database.$queryRaw<Array<{ id: string }>>`
              SELECT id::text AS id FROM "Player"
              WHERE "organizationId" = ${organizationId}::uuid
                AND "deletedAt" IS NULL
                AND id::text LIKE ${`${idPrefix}%`}
              LIMIT 20`
          ).map((row) => row.id)
        : [];
    const where = {
      organizationId,
      deletedAt: null,
      ...(term
        ? {
            OR: [
              { displayName: { contains: term, mode: 'insensitive' as const } },
              { externalRef: { equals: term, mode: 'insensitive' as const } },
              ...(idMatches.length ? [{ id: { in: idMatches } }] : []),
            ],
          }
        : {}),
    };
    return this.page(
      () => this.database.player.count({ where }),
      (skip, take) =>
        this.database.player.findMany({
          where,
          skip,
          take,
          orderBy: { displayName: 'asc' },
          select: {
            id: true,
            displayName: true,
            nameBn: true,
            externalRef: true,
            nationality: true,
            playingRoles: true,
            battingStyle: true,
            bowlingStyle: true,
            footballPosition: true,
            privacy: true,
            profilePhotoFileId: true,
            createdAt: true,
          },
        }),
      query,
    );
  }

  async createPlayer(userId: string, organizationId: string, input: PlayerInput) {
    await this.teamWriteAccess(userId, organizationId, null);
    try {
      const player = await this.database.player.create({
        data: { ...(input as unknown as Prisma.PlayerUncheckedCreateInput), organizationId },
      });
      await this.audit(organizationId, userId, 'player.created', player.id, null, input);
      return player;
    } catch (error) {
      this.unique(error, 'PLAYER_EXTERNAL_REF_EXISTS');
    }
  }

  async updatePlayer(userId: string, organizationId: string, playerId: string, input: unknown) {
    await this.authorize(userId, organizationId, true);
    await this.requiredPlayer(organizationId, playerId);
    const player = await this.database.player.update({
      where: { id: playerId },
      data: input as Prisma.PlayerUncheckedUpdateInput,
    });
    await this.audit(organizationId, userId, 'player.updated', playerId, null, input);
    return player;
  }

  async deletePlayer(userId: string, organizationId: string, playerId: string) {
    await this.authorize(userId, organizationId, true);
    await this.requiredPlayer(organizationId, playerId);
    const active = await this.database.teamRoster.count({
      where: { organizationId, playerId, deletedAt: null, status: { in: ['ACTIVE', 'PENDING'] } },
    });
    if (active)
      throw new ConflictException({
        code: 'PLAYER_IN_ACTIVE_ROSTER',
        message: 'Remove the player from active rosters first.',
      });
    await this.database.player.update({ where: { id: playerId }, data: { deletedAt: new Date() } });
    await this.audit(organizationId, userId, 'player.deleted', playerId, null, null);
    return { deleted: true };
  }

  async uploadPlayerPhoto(
    userId: string,
    organizationId: string,
    playerId: string,
    file: Express.Multer.File | undefined,
  ) {
    await this.authorize(userId, organizationId, true);
    if (!file)
      throw new BadRequestException({ code: 'FILE_REQUIRED', message: 'Choose an image.' });
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype))
      throw new BadRequestException({
        code: 'FILE_TYPE_INVALID',
        message: 'Use a JPG, PNG, or WebP image.',
      });
    if (!matchesDeclaredFileType(file.buffer, file.mimetype))
      throw new BadRequestException({
        code: 'FILE_CONTENT_INVALID',
        message: 'The file contents do not match the declared image type.',
      });
    if (file.size > this.config.auth.maxUploadBytes)
      throw new BadRequestException({
        code: 'FILE_TOO_LARGE',
        message: 'The file exceeds the upload limit.',
      });
    const player = await this.requiredPlayer(organizationId, playerId);
    const extension = file.mimetype.split('/')[1] === 'jpeg' ? 'jpg' : file.mimetype.split('/')[1];
    const key = `${organizationId}/players/${playerId}/${randomUUID()}-photo.${extension}`;
    await this.storage.put(key, file.buffer, file.mimetype);
    try {
      return await this.database.$transaction(async (tx) => {
        const asset = await tx.fileAsset.create({
          data: {
            organizationId,
            uploadedById: userId,
            storageDriver: this.config.storage.driver,
            storageKey: key,
            originalName: file.originalname.slice(0, 255),
            contentType: file.mimetype,
            byteSize: file.size,
            checksumSha256: createHash('sha256').update(file.buffer).digest('hex'),
            ownerType: 'Player',
            ownerId: playerId,
            metadata: { kind: 'player-photo' },
          },
        });
        await tx.player.update({ where: { id: playerId }, data: { profilePhotoFileId: asset.id } });
        if (player.profilePhotoFileId)
          await tx.fileAsset.updateMany({
            where: { id: player.profilePhotoFileId, organizationId },
            data: { deletedAt: new Date() },
          });
        await this.audit(organizationId, userId, 'player.photo_uploaded', playerId, null, {
          fileAssetId: asset.id,
        });
        return { fileAssetId: asset.id };
      });
    } catch (error) {
      await this.storage.delete(key);
      throw error;
    }
  }

  async roster(userId: string, organizationId: string, tournamentId: string, query: Page) {
    await this.authorize(userId, organizationId);
    await this.requiredTournament(organizationId, tournamentId);
    const where = {
      organizationId,
      tournamentId,
      deletedAt: null,
      ...(query.search
        ? { player: { displayName: { contains: query.search, mode: 'insensitive' as const } } }
        : {}),
    };
    return this.page(
      () => this.database.teamRoster.count({ where }),
      (skip, take) =>
        this.database.teamRoster.findMany({
          where,
          skip,
          take,
          orderBy: [{ team: { name: 'asc' } }, { jerseyNumber: 'asc' }],
          include: {
            team: { select: { id: true, name: true, shortName: true } },
            player: {
              select: { id: true, displayName: true, playingRoles: true, profilePhotoFileId: true },
            },
          },
        }),
      query,
    );
  }

  async upsertRoster(
    userId: string,
    organizationId: string,
    tournamentId: string,
    input: RosterInput,
  ) {
    await this.requiredTournament(organizationId, tournamentId);
    await this.teamWriteAccess(userId, organizationId, input.teamId, tournamentId);
    const setting = await this.database.tournamentSetting.findUnique({ where: { tournamentId } });
    if (setting?.rosterLockAt && setting.rosterLockAt <= new Date())
      throw new ConflictException({
        code: 'ROSTER_LOCKED',
        message: 'The tournament roster is locked.',
      });
    await this.requiredTeam(organizationId, input.teamId);
    await this.requiredPlayer(organizationId, input.playerId);
    if (
      input.jerseyNumber !== null &&
      input.jerseyNumber !== undefined &&
      setting?.enforceUniqueJerseyNumbers !== false
    ) {
      const duplicate = await this.database.teamRoster.findFirst({
        where: {
          organizationId,
          tournamentId,
          teamId: input.teamId,
          jerseyNumber: input.jerseyNumber,
          deletedAt: null,
          NOT: { playerId: input.playerId },
        },
      });
      if (duplicate)
        throw new ConflictException({
          code: 'DUPLICATE_JERSEY_NUMBER',
          message: 'That jersey number is already assigned to this team.',
        });
    }
    const rosterData = input as Prisma.TeamRosterUncheckedCreateInput;
    const result = await this.database.teamRoster.upsert({
      where: {
        tournamentId_teamId_playerId: {
          tournamentId,
          teamId: input.teamId,
          playerId: input.playerId,
        },
      },
      create: { ...rosterData, organizationId, tournamentId },
      update: { ...(rosterData as Prisma.TeamRosterUncheckedUpdateInput), deletedAt: null },
    });
    await this.audit(organizationId, userId, 'roster.updated', result.id, null, input);
    return result;
  }

  /** PlaySync player profiles a squad builder can add, by name or player ID. */
  async searchProfiles(userId: string, organizationId: string, query: ProfileSearchInput) {
    await this.authorize(userId, organizationId);
    const rows = await this.database.playerProfile.findMany({
      where: this.profiles.searchWhere(query.q, query.sport),
      select: {
        id: true,
        code: true,
        displayName: true,
        city: true,
        primaryRole: true,
        preferredNumber: true,
        photoKey: true,
        updatedAt: true,
        sport: { select: { code: true } },
        players: { where: { organizationId, deletedAt: null }, select: { id: true } },
      },
      orderBy: { displayName: 'asc' },
      take: 10,
    });
    return {
      items: rows.map(({ players, photoKey, sport, ...row }) => ({
        ...row,
        sport: sport.code.toLowerCase(),
        photoVersion: photoKey ? row.updatedAt.getTime() : null,
        organizationPlayerId: players[0]?.id ?? null,
      })),
    };
  }

  /**
   * Adds a PlaySync profile to a squad. The organization gets its own Player record linked to
   * the profile (made once, reused for every later tournament), so scoring and statistics keep
   * working exactly as for players typed in by hand.
   */
  async addProfileToRoster(
    userId: string,
    organizationId: string,
    tournamentId: string,
    input: ProfileRosterInput,
  ) {
    const tournament = await this.database.tournament.findFirst({
      where: { id: tournamentId, organizationId, deletedAt: null },
      select: { sport: { select: { code: true } } },
    });
    if (!tournament) throw this.notFound();
    await this.teamWriteAccess(userId, organizationId, input.teamId, tournamentId);
    const profile = await this.database.playerProfile.findFirst({
      where: { code: input.profileCode, deletedAt: null },
      include: { sport: { select: { code: true } } },
    });
    if (!profile)
      throw new NotFoundException({
        code: 'PLAYER_PROFILE_NOT_FOUND',
        message: `No player has the ID ${input.profileCode}.`,
      });
    const sport = tournament.sport.code.toLowerCase();
    if (profile.sport.code.toLowerCase() !== sport)
      throw new ConflictException({
        code: 'PLAYER_PROFILE_SPORT_MISMATCH',
        message: `${profile.code} is a ${profile.sport.code.toLowerCase()} profile; this is a ${sport} tournament.`,
      });
    let player = await this.database.player.findFirst({
      where: { organizationId, profileId: profile.id },
    });
    const role = input.roleLabel ?? profile.primaryRole;
    if (!player) {
      player = await this.database.player.create({
        data: {
          organizationId,
          profileId: profile.id,
          displayName: profile.displayName,
          nameBn: profile.nameBn,
          nationality: profile.country,
          playingRoles: sport === 'cricket' && role ? [role] : [],
          footballPosition: sport === 'football' ? role : null,
          battingStyle: profile.battingStyle,
          bowlingStyle: profile.bowlingStyle,
        },
      });
      await this.audit(organizationId, userId, 'player.created_from_profile', player.id, null, {
        profileCode: profile.code,
      });
    } else if (player.deletedAt) {
      player = await this.database.player.update({
        where: { id: player.id },
        data: { deletedAt: null, displayName: profile.displayName },
      });
    }
    const elsewhere = await this.database.teamRoster.findFirst({
      where: {
        tournamentId,
        playerId: player.id,
        deletedAt: null,
        status: { in: ['ACTIVE', 'PENDING'] },
        NOT: { teamId: input.teamId },
      },
      select: { team: { select: { name: true } } },
    });
    if (elsewhere)
      throw new ConflictException({
        code: 'PLAYER_IN_OTHER_TEAM',
        message: `${profile.displayName} already plays for ${elsewhere.team.name} in this tournament.`,
      });
    const jerseyNumber = input.jerseyNumber ?? profile.preferredNumber ?? null;
    const taken =
      jerseyNumber === null
        ? null
        : await this.database.teamRoster.findFirst({
            where: {
              tournamentId,
              teamId: input.teamId,
              jerseyNumber,
              deletedAt: null,
              NOT: { playerId: player.id },
            },
            select: { id: true },
          });
    const entry = await this.upsertRoster(userId, organizationId, tournamentId, {
      teamId: input.teamId,
      playerId: player.id,
      // The player's favourite number is only a suggestion; drop it when it is taken.
      jerseyNumber: input.jerseyNumber ?? (taken ? null : jerseyNumber),
      roleLabel: role,
      isCaptain: false,
      isViceCaptain: false,
      isWicketkeeper: role === 'WICKETKEEPER' || role === 'GOALKEEPER',
      startingEligible: true,
    });
    return {
      ...entry,
      player: { id: player.id, displayName: player.displayName },
      profileCode: profile.code,
    };
  }

  async removeRoster(
    userId: string,
    organizationId: string,
    tournamentId: string,
    rosterId: string,
  ) {
    const entry = await this.database.teamRoster.findFirst({
      where: { id: rosterId, organizationId, tournamentId, deletedAt: null },
      select: { teamId: true },
    });
    if (!entry) throw this.notFound();
    await this.teamWriteAccess(userId, organizationId, entry.teamId, tournamentId);
    const setting = await this.database.tournamentSetting.findUnique({ where: { tournamentId } });
    if (setting?.rosterLockAt && setting.rosterLockAt <= new Date())
      throw new ConflictException({
        code: 'ROSTER_LOCKED',
        message: 'The tournament roster is locked.',
      });
    const result = await this.database.teamRoster.updateMany({
      where: { id: rosterId, organizationId, tournamentId, deletedAt: null },
      data: { deletedAt: new Date(), status: 'RELEASED', releasedAt: new Date() },
    });
    if (!result.count) throw this.notFound();
    await this.audit(organizationId, userId, 'roster.removed', rosterId, null, null);
    return { removed: true };
  }

  async registrations(userId: string, organizationId: string, tournamentId: string) {
    await this.authorize(userId, organizationId);
    await this.requiredTournament(organizationId, tournamentId);
    return this.database.tournamentTeamRegistration.findMany({
      where: { organizationId, tournamentId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      include: { team: { select: { id: true, name: true, shortName: true, status: true } } },
    });
  }

  async registerTeam(userId: string, organizationId: string, tournamentId: string, teamId: string) {
    await this.authorize(userId, organizationId, true);
    await this.requiredTournament(organizationId, tournamentId);
    await this.requiredTeam(organizationId, teamId);
    const teamCount = await this.database.tournamentTeamRegistration.count({
      where: {
        organizationId,
        tournamentId,
        deletedAt: null,
        status: { not: 'WITHDRAWN' },
      },
    });
    await this.entitlements.assertCapacity(tournamentId, 'max_teams', teamCount);
    try {
      const registration = await this.database.tournamentTeamRegistration.create({
        data: { organizationId, tournamentId, teamId },
      });
      await this.audit(
        organizationId,
        userId,
        'team.registration_submitted',
        registration.id,
        null,
        { teamId, tournamentId },
      );
      return registration;
    } catch (error) {
      this.unique(error, 'TEAM_ALREADY_REGISTERED');
    }
  }

  async updateRegistration(
    userId: string,
    organizationId: string,
    registrationId: string,
    input: {
      status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
      notes?: string | null | undefined;
    },
  ) {
    await this.authorize(userId, organizationId, true);
    const existing = await this.database.tournamentTeamRegistration.findFirst({
      where: { id: registrationId, organizationId, deletedAt: null },
    });
    if (!existing) throw this.notFound();
    const registration = await this.database.tournamentTeamRegistration.update({
      where: { id: registrationId },
      data: { status: input.status, notes: input.notes ?? null, reviewedAt: new Date() },
    });
    await this.audit(
      organizationId,
      userId,
      'team.registration_updated',
      registrationId,
      existing,
      input,
    );
    return registration;
  }

  async venues(userId: string, organizationId: string, query: Page) {
    await this.authorize(userId, organizationId);
    const where = {
      organizationId,
      deletedAt: null,
      ...(query.search ? { name: { contains: query.search, mode: 'insensitive' as const } } : {}),
    };
    return this.page(
      () => this.database.venue.count({ where }),
      (skip, take) => this.database.venue.findMany({ where, skip, take, orderBy: { name: 'asc' } }),
      query,
    );
  }

  async createVenue(userId: string, organizationId: string, input: VenueInput) {
    await this.authorize(userId, organizationId, true);
    try {
      return await this.database.venue.create({
        data: { ...(input as Prisma.VenueUncheckedCreateInput), organizationId },
      });
    } catch (error) {
      this.unique(error, 'VENUE_SLUG_EXISTS');
    }
  }

  async updateVenue(userId: string, organizationId: string, venueId: string, input: unknown) {
    await this.authorize(userId, organizationId, true);
    const current = await this.database.venue.findFirst({
      where: { id: venueId, organizationId, deletedAt: null },
    });
    if (!current) throw this.notFound();
    try {
      return await this.database.venue.update({
        where: { id: venueId },
        data: input as Prisma.VenueUncheckedUpdateInput,
      });
    } catch (error) {
      this.unique(error, 'VENUE_SLUG_EXISTS');
    }
  }

  async officials(userId: string, organizationId: string, query: Page) {
    await this.authorize(userId, organizationId);
    const where = {
      organizationId,
      deletedAt: null,
      ...(query.search
        ? { displayName: { contains: query.search, mode: 'insensitive' as const } }
        : {}),
    };
    return this.page(
      () => this.database.official.count({ where }),
      (skip, take) =>
        this.database.official.findMany({ where, skip, take, orderBy: { displayName: 'asc' } }),
      query,
    );
  }

  async createOfficial(userId: string, organizationId: string, input: OfficialInput) {
    await this.authorize(userId, organizationId, true);
    const official = await this.database.official.create({
      data: { ...(input as Prisma.OfficialUncheckedCreateInput), organizationId },
    });
    await this.audit(organizationId, userId, 'official.created', official.id, null, input);
    return official;
  }

  async updateOfficial(userId: string, organizationId: string, officialId: string, input: unknown) {
    await this.authorize(userId, organizationId, true);
    const existing = await this.database.official.findFirst({
      where: { id: officialId, organizationId, deletedAt: null },
    });
    if (!existing) throw this.notFound();
    return this.database.official.update({
      where: { id: officialId },
      data: input as Prisma.OfficialUncheckedUpdateInput,
    });
  }

  async deleteOfficial(userId: string, organizationId: string, officialId: string) {
    await this.authorize(userId, organizationId, true);
    const result = await this.database.official.updateMany({
      where: { id: officialId, organizationId, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    if (!result.count) throw this.notFound();
    return { deleted: true };
  }

  async previewCsv(userId: string, organizationId: string, csv: string, kind: 'teams' | 'players') {
    await this.authorize(userId, organizationId, true);
    const rows = this.parseCsv(csv);
    const required = kind === 'teams' ? ['name', 'slug'] : ['displayName'];
    const errors = rows.flatMap((row, index) =>
      required
        .filter((field) => !row[field])
        .map((field) => ({ row: index + 2, field, message: 'Required value is missing.' })),
    );
    return {
      kind,
      totalRows: rows.length,
      validRows: rows.length - new Set(errors.map((error) => error.row)).size,
      errors,
      sample: rows.slice(0, 5),
    };
  }

  async importCsv(userId: string, organizationId: string, csv: string, kind: 'teams' | 'players') {
    const preview = await this.previewCsv(userId, organizationId, csv, kind);
    if (preview.errors.length)
      throw new BadRequestException({
        code: 'CSV_VALIDATION_FAILED',
        message: 'Fix the reported CSV rows before importing.',
        details: preview,
      });
    const rows = this.parseCsv(csv);
    const errors: Array<{ row: number; message: string }> = [];
    for (const [index, row] of rows.entries()) {
      const value = (field: string) => row[field] ?? '';
      try {
        if (kind === 'teams')
          await this.createTeam(userId, organizationId, {
            name: value('name'),
            slug: value('slug'),
            shortName: value('shortName') || null,
            primaryColor: value('primaryColor') || null,
            secondaryColor: value('secondaryColor') || null,
            managerName: value('managerName') || null,
            managerEmail: value('managerEmail') || null,
            managerPhone: value('managerPhone') || null,
            status: 'ACTIVE',
          });
        else
          await this.createPlayer(userId, organizationId, {
            displayName: value('displayName'),
            nameBn: value('nameBn') || null,
            dateOfBirth: value('dateOfBirth') ? new Date(value('dateOfBirth')) : null,
            nationality: value('nationality') || null,
            externalRef: value('externalRef') || null,
            contactEmail: value('contactEmail') || null,
            contactPhone: value('contactPhone') || null,
            playingRoles: value('playingRoles') ? value('playingRoles').split('|') : [],
            battingStyle: value('battingStyle') || null,
            bowlingStyle: value('bowlingStyle') || null,
            footballPosition: value('footballPosition') || null,
            privacy: { showContact: false, showDateOfBirth: false },
          });
      } catch (error) {
        errors.push({
          row: index + 2,
          message: error instanceof Error ? error.message : 'Import failed.',
        });
      }
    }
    return { imported: rows.length - errors.length, errors };
  }

  exportCsv(rows: Array<Record<string, unknown>>, kind: 'teams' | 'players') {
    const fields =
      kind === 'teams'
        ? [
            'name',
            'slug',
            'shortName',
            'primaryColor',
            'secondaryColor',
            'managerName',
            'managerEmail',
            'managerPhone',
          ]
        : [
            'displayName',
            'nameBn',
            'dateOfBirth',
            'nationality',
            'externalRef',
            'contactEmail',
            'contactPhone',
            'playingRoles',
            'battingStyle',
            'bowlingStyle',
            'footballPosition',
          ];
    const quote = (value: unknown) => {
      const normalized =
        value === null || value === undefined
          ? ''
          : typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
            ? String(value)
            : JSON.stringify(value);
      return `"${normalized.replaceAll('"', '""')}"`;
    };
    return [
      fields.join(','),
      ...rows.map((row) => fields.map((field) => quote(row[field])).join(',')),
    ].join('\r\n');
  }

  private parseCsv(csv: string) {
    const lines = csv
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/)
      .filter((line) => line.trim());
    if (!lines.length) return [];
    const parse = (line: string) =>
      line
        .match(/(?:^|,)\s*(?:"((?:""|[^"])*)"|([^,]*))/g)
        ?.map((part) =>
          part.replace(/^,\s*/, '').replace(/^"|"$/g, '').replaceAll('""', '"').trim(),
        ) ?? [];
    const headerLine = lines[0];
    if (!headerLine) return [];
    const headers = parse(headerLine);
    return lines
      .slice(1)
      .map((line) =>
        Object.fromEntries(headers.map((header, index) => [header, parse(line)[index] ?? ''])),
      );
  }

  private async requiredTeam(organizationId: string, teamId: string) {
    const item = await this.database.team.findFirst({
      where: { id: teamId, organizationId, deletedAt: null },
    });
    if (!item) throw this.notFound();
    return item;
  }
  private async requiredPlayer(organizationId: string, playerId: string) {
    const item = await this.database.player.findFirst({
      where: { id: playerId, organizationId, deletedAt: null },
    });
    if (!item) throw this.notFound();
    return item;
  }
  private async requiredTournament(organizationId: string, tournamentId: string) {
    const item = await this.database.tournament.findFirst({
      where: { id: tournamentId, organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!item) throw this.notFound();
    return item;
  }
  private unique(error: unknown, code: string): never {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
      throw new ConflictException({ code, message: 'A record with that value already exists.' });
    throw error;
  }
  private async audit(
    organizationId: string,
    actorUserId: string,
    action: string,
    resourceId: string,
    before: unknown,
    after: unknown,
  ) {
    await this.database.auditLog.create({
      data: {
        organizationId,
        actorUserId,
        actorType: 'USER',
        action,
        entityType: 'PARTICIPANT',
        entityId: resourceId,
        before: (before ?? Prisma.JsonNull) as Prisma.InputJsonValue,
        after: (after ?? Prisma.JsonNull) as Prisma.InputJsonValue,
      },
    });
  }
}
