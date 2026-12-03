import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { getApiConfig } from '@playsync/config';
import { Prisma } from '@playsync/database';
import { project, rebuild } from '@playsync/cricket-engine';
import {
  calculateStandings as calculateFootballStandings,
  project as projectFootball,
  rebuild as rebuildFootball,
  type FootballEvent,
  type FootballSettings,
} from '@playsync/football-engine';
import {
  defaultOverlayConfig,
  mapProjectionToOverlayScore,
  overlayConfigSchema,
  type OverlayConfig,
  type OverlaySnapshot,
  type OverlayTeam,
} from '@playsync/overlay-sdk';
import { createHash, randomUUID } from 'node:crypto';
import { DatabaseService } from '../database/database.service.js';
import { StorageProvider } from '../infrastructure/storage.provider.js';
import { OrganizationService } from '../organizations/organization.service.js';
import { matchesDeclaredFileType } from '../security/file-signature.js';
import { CryptoService } from '../security/crypto.service.js';
import { OverlayConnectionRegistry } from './overlay-connection.registry.js';
import { cricketSettingsFromRules, toCricketEvents } from '../common/cricket-rules.js';

type UpdateInput = {
  enabled?: boolean | undefined;
  expiresAt?: Date | null | undefined;
  configuration?: Record<string, unknown> | undefined;
};
type IssuedOverlay = {
  id: string;
  enabled: boolean;
  expiresAt: Date | null;
  tokenHint: string;
  configuration: OverlayConfig;
  createdAt: Date;
  rotatedAt: Date | null;
  lastUsedAt: Date | null;
  token: string;
  baseUrl: string;
};

@Injectable()
export class OverlayService {
  private readonly snapshotCache = new Map<
    string,
    { expiresAt: number; value: Promise<OverlaySnapshot> }
  >();
  private readonly config = getApiConfig();

  constructor(
    private readonly database: DatabaseService,
    private readonly organizations: OrganizationService,
    private readonly crypto: CryptoService,
    private readonly storage: StorageProvider,
    private readonly connections: OverlayConnectionRegistry,
  ) {}

  private async authorize(
    userId: string,
    organizationId: string,
    tournamentId: string,
    matchId: string,
  ) {
    await this.organizations.assertPermissions(userId, organizationId, ['overlays.manage']);
    const match = await this.database.match.findFirst({
      where: { id: matchId, organizationId, tournamentId, deletedAt: null },
      select: { id: true, sport: { select: { code: true } } },
    });
    if (!match) {
      throw new NotFoundException({ code: 'MATCH_NOT_FOUND', message: 'Match not found.' });
    }
    return match.sport.code === 'football' ? ('football' as const) : ('cricket' as const);
  }

  private publicUrl(token: string): string {
    return `${this.config.overlayUrl}/o/${token}`;
  }

  async studio(userId: string, organizationId: string, tournamentId: string, matchId: string) {
    const sport = await this.authorize(userId, organizationId, tournamentId, matchId);
    const overlay = await this.database.overlayAccess.findFirst({
      where: { organizationId, tournamentId, matchId, revokedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    const [teams, branding] = await Promise.all([
      this.studioTeams(tournamentId, matchId),
      this.studioBranding(tournamentId),
    ]);
    if (!overlay) return { overlay: null, sport, teams, branding };
    return {
      sport,
      teams,
      branding,
      overlay: {
        id: overlay.id,
        enabled: overlay.enabled,
        expiresAt: overlay.expiresAt,
        tokenHint: overlay.tokenHint,
        configuration: overlayConfigSchema.parse({
          ...defaultOverlayConfig,
          ...(overlay.configuration as object),
        }),
        baseUrl: null,
        createdAt: overlay.createdAt,
        rotatedAt: overlay.rotatedAt,
        lastUsedAt: overlay.lastUsedAt,
      },
    };
  }

  async issue(
    userId: string,
    organizationId: string,
    tournamentId: string,
    matchId: string,
    expiresAt?: Date | null,
  ): Promise<IssuedOverlay> {
    await this.authorize(userId, organizationId, tournamentId, matchId);
    if (expiresAt && expiresAt <= new Date()) {
      throw new BadRequestException({
        code: 'OVERLAY_EXPIRY_INVALID',
        message: 'Overlay expiry must be in the future.',
      });
    }
    const existing = await this.database.overlayAccess.findFirst({
      where: { organizationId, tournamentId, matchId, revokedAt: null },
    });
    if (existing) return this.rotate(userId, organizationId, tournamentId, matchId, expiresAt);
    const token = this.crypto.randomToken(32);
    const overlay = await this.database.overlayAccess.create({
      data: {
        organizationId,
        tournamentId,
        matchId,
        tokenHash: this.crypto.hashToken(token),
        tokenHint: token.slice(-8),
        ...(expiresAt !== undefined ? { expiresAt } : {}),
        createdById: userId,
        configuration: defaultOverlayConfig,
      },
    });
    await this.audit(overlay.id, organizationId, tournamentId, userId, 'overlay.issued');
    return { ...this.organizerView(overlay), token, baseUrl: this.publicUrl(token) };
  }

  async rotate(
    userId: string,
    organizationId: string,
    tournamentId: string,
    matchId: string,
    expiresAt?: Date | null,
  ): Promise<IssuedOverlay> {
    await this.authorize(userId, organizationId, tournamentId, matchId);
    const current = await this.database.overlayAccess.findFirst({
      where: { organizationId, tournamentId, matchId, revokedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!current) return this.issue(userId, organizationId, tournamentId, matchId, expiresAt);
    if (expiresAt && expiresAt <= new Date()) {
      throw new BadRequestException({
        code: 'OVERLAY_EXPIRY_INVALID',
        message: 'Overlay expiry must be in the future.',
      });
    }
    const token = this.crypto.randomToken(32);
    const overlay = await this.database.overlayAccess.update({
      where: { id: current.id },
      data: {
        tokenHash: this.crypto.hashToken(token),
        tokenHint: token.slice(-8),
        expiresAt: expiresAt === undefined ? current.expiresAt : expiresAt,
        enabled: true,
        rotatedAt: new Date(),
      },
    });
    await this.closeOverlaySessions(overlay.id);
    this.connections.revoke(overlay.id);
    await this.audit(overlay.id, organizationId, tournamentId, userId, 'overlay.rotated');
    return { ...this.organizerView(overlay), token, baseUrl: this.publicUrl(token) };
  }

  async update(
    userId: string,
    organizationId: string,
    tournamentId: string,
    matchId: string,
    input: UpdateInput,
  ) {
    await this.authorize(userId, organizationId, tournamentId, matchId);
    const current = await this.requiredOrganizerOverlay(organizationId, tournamentId, matchId);
    if (input.expiresAt && input.expiresAt <= new Date()) {
      throw new BadRequestException({
        code: 'OVERLAY_EXPIRY_INVALID',
        message: 'Overlay expiry must be in the future.',
      });
    }
    const configuration = input.configuration
      ? overlayConfigSchema.parse({
          ...defaultOverlayConfig,
          ...(current.configuration as object),
          ...input.configuration,
        })
      : undefined;
    const overlay = await this.database.overlayAccess.update({
      where: { id: current.id },
      data: {
        ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
        ...(input.expiresAt !== undefined ? { expiresAt: input.expiresAt } : {}),
        ...(configuration ? { configuration } : {}),
      },
    });
    if (input.enabled === false) {
      await this.closeOverlaySessions(overlay.id);
      this.connections.revoke(overlay.id);
    } else {
      this.snapshotCache.delete(overlay.id);
      this.connections.notify(overlay.id);
    }
    await this.audit(overlay.id, organizationId, tournamentId, userId, 'overlay.updated');
    return this.organizerView(overlay);
  }

  async cue(
    userId: string,
    organizationId: string,
    tournamentId: string,
    matchId: string,
    eventType: string,
  ) {
    await this.authorize(userId, organizationId, tournamentId, matchId);
    const overlay = await this.requiredOrganizerOverlay(organizationId, tournamentId, matchId);
    if (!overlay.enabled) {
      throw new BadRequestException({
        code: 'OVERLAY_DISABLED',
        message: 'Resume the overlay link before playing an animation.',
      });
    }
    this.connections.cue(overlay.id, eventType);
    return { ok: true };
  }

  uploadSponsor(
    userId: string,
    organizationId: string,
    tournamentId: string,
    matchId: string,
    file: Express.Multer.File | undefined,
  ) {
    return this.uploadAsset(userId, organizationId, tournamentId, matchId, file, 'sponsor');
  }

  /** Upload a sponsor logo (added to the sponsor list) or the tournament logo used on air. */
  async uploadAsset(
    userId: string,
    organizationId: string,
    tournamentId: string,
    matchId: string,
    file: Express.Multer.File | undefined,
    kind: 'sponsor' | 'tournament-logo',
    name?: string,
  ) {
    await this.authorize(userId, organizationId, tournamentId, matchId);
    if (!file)
      throw new BadRequestException({ code: 'FILE_REQUIRED', message: 'Choose an image.' });
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
      throw new BadRequestException({
        code: 'FILE_TYPE_INVALID',
        message: 'Use a JPG, PNG, or WebP image.',
      });
    }
    if (!matchesDeclaredFileType(file.buffer, file.mimetype)) {
      throw new BadRequestException({
        code: 'FILE_CONTENT_INVALID',
        message: 'The file contents do not match the declared image type.',
      });
    }
    if (file.size > this.config.auth.maxUploadBytes) {
      throw new BadRequestException({
        code: 'FILE_TOO_LARGE',
        message: 'The file exceeds the upload limit.',
      });
    }
    const overlay = await this.requiredOrganizerOverlay(organizationId, tournamentId, matchId);
    const extension = file.mimetype === 'image/jpeg' ? 'jpg' : file.mimetype.split('/')[1];
    const key = `${organizationId}/overlays/${overlay.id}/${randomUUID()}-${kind}.${extension}`;
    await this.storage.put(key, file.buffer, file.mimetype);
    try {
      const asset = await this.database.fileAsset.create({
        data: {
          organizationId,
          tournamentId,
          uploadedById: userId,
          storageDriver: this.config.storage.driver,
          storageKey: key,
          originalName: file.originalname.slice(0, 255),
          contentType: file.mimetype,
          byteSize: file.size,
          checksumSha256: createHash('sha256').update(file.buffer).digest('hex'),
          ownerType: 'OverlayAccess',
          ownerId: overlay.id,
          metadata: { kind: kind === 'sponsor' ? 'sponsor-logo' : 'tournament-logo' },
        },
      });
      const current = overlayConfigSchema.parse({
        ...defaultOverlayConfig,
        ...(overlay.configuration as object),
      });
      if (kind === 'sponsor' && current.sponsors.length >= 8) {
        throw new BadRequestException({
          code: 'SPONSOR_LIMIT',
          message: 'Up to 8 sponsors can be shown. Remove one first.',
        });
      }
      const configuration = overlayConfigSchema.parse(
        kind === 'sponsor'
          ? {
              ...current,
              sponsors: [
                ...current.sponsors,
                {
                  name: (name ?? file.originalname.replace(/\.[a-z0-9]+$/i, ''))
                    .trim()
                    .slice(0, 60),
                  fileId: asset.id,
                },
              ],
            }
          : { ...current, tournamentLogoFileId: asset.id },
      );
      await this.database.overlayAccess.update({
        where: { id: overlay.id },
        data: { configuration },
      });
      this.snapshotCache.delete(overlay.id);
      this.connections.notify(overlay.id);
      await this.audit(
        overlay.id,
        organizationId,
        tournamentId,
        userId,
        kind === 'sponsor' ? 'overlay.sponsor_uploaded' : 'overlay.logo_uploaded',
      );
      return { fileAssetId: asset.id };
    } catch (error) {
      await this.storage.delete(key);
      throw error;
    }
  }

  async resolveToken(token: string) {
    if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) throw this.denied();
    const overlay = await this.database.overlayAccess.findUnique({
      where: { tokenHash: this.crypto.hashToken(token) },
    });
    if (
      !overlay ||
      !overlay.enabled ||
      overlay.revokedAt ||
      (overlay.expiresAt && overlay.expiresAt <= new Date())
    ) {
      throw this.denied();
    }
    return overlay;
  }

  async snapshot(token: string): Promise<OverlaySnapshot> {
    const overlay = await this.resolveToken(token);
    const cached = this.snapshotCache.get(overlay.id);
    if (cached && cached.expiresAt > Date.now()) return cached.value;
    const value = this.buildSnapshot(token, overlay).catch((error: unknown) => {
      this.snapshotCache.delete(overlay.id);
      throw error;
    });
    this.snapshotCache.set(overlay.id, { expiresAt: Date.now() + 250, value });
    return value;
  }

  /** What the broadcast takes from the tournament settings: its logo and sponsors. */
  private async studioBranding(tournamentId: string) {
    const tournament = await this.database.tournament.findUnique({
      where: { id: tournamentId },
      select: { logoFileId: true, sponsorInfo: true },
    });
    const sponsors = Array.isArray(tournament?.sponsorInfo)
      ? (tournament.sponsorInfo as Array<{ name?: string; logoFileId?: string | null }>)
      : [];
    return {
      tournamentLogo: Boolean(tournament?.logoFileId),
      sponsors: sponsors
        .filter((sponsor) => Boolean(sponsor.name))
        .map((sponsor) => ({ name: sponsor.name!, hasLogo: Boolean(sponsor.logoFileId) })),
    };
  }

  /** Teams and squads of the match, so the studio can manage logos, photos and the spotlight. */
  private async studioTeams(tournamentId: string, matchId: string) {
    const participants = await this.database.matchParticipant.findMany({
      where: { matchId, deletedAt: null, teamId: { not: null } },
      orderBy: { displayOrder: 'asc' },
      select: {
        team: {
          select: {
            id: true,
            name: true,
            shortName: true,
            primaryColor: true,
            logoFileId: true,
            rosters: {
              where: { tournamentId, deletedAt: null, status: 'ACTIVE' },
              orderBy: [{ isCaptain: 'desc' }, { jerseyNumber: 'asc' }],
              select: {
                jerseyNumber: true,
                isCaptain: true,
                player: { select: { id: true, displayName: true, profilePhotoFileId: true } },
              },
            },
          },
        },
      },
    });
    return participants.flatMap(({ team }) =>
      team
        ? [
            {
              id: team.id,
              name: team.name,
              shortName: team.shortName,
              color: team.primaryColor,
              hasLogo: Boolean(team.logoFileId),
              players: team.rosters.map((entry) => ({
                id: entry.player.id,
                name: entry.player.displayName,
                jerseyNumber: entry.jerseyNumber,
                captain: entry.isCaptain,
                hasPhoto: Boolean(entry.player.profilePhotoFileId),
              })),
            },
          ]
        : [],
    );
  }

  private async buildSnapshot(
    token: string,
    overlay: Awaited<ReturnType<OverlayService['resolveToken']>>,
  ): Promise<OverlaySnapshot> {
    const match = await this.database.match.findFirst({
      where: { id: overlay.matchId, deletedAt: null },
      select: {
        id: true,
        code: true,
        name: true,
        roundLabel: true,
        status: true,
        scheduledAt: true,
        venue: { select: { name: true } },
        sport: { select: { code: true } },
        tournament: {
          select: {
            name: true,
            logoFileId: true,
            sponsorInfo: true,
            setting: { select: { rules: true } },
          },
        },
        participants: {
          where: { deletedAt: null },
          orderBy: { displayOrder: 'asc' },
          select: {
            side: true,
            slotLabel: true,
            team: {
              select: {
                id: true,
                name: true,
                shortName: true,
                primaryColor: true,
                logoFileId: true,
                rosters: {
                  where: { tournamentId: overlay.tournamentId, deletedAt: null, status: 'ACTIVE' },
                  orderBy: [{ isCaptain: 'desc' }, { jerseyNumber: 'asc' }],
                  select: {
                    shirtNumber: true,
                    jerseyNumber: true,
                    roleLabel: true,
                    isCaptain: true,
                    isWicketkeeper: true,
                    player: {
                      select: { id: true, displayName: true, profilePhotoFileId: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!match) throw this.denied();
    const [latest, tournamentMatches] = await Promise.all([
      this.database.matchSnapshot.findFirst({
        where: { matchId: match.id },
        orderBy: { sequence: 'desc' },
        select: { sequence: true, state: true },
      }),
      this.database.match.findMany({
        where: { tournamentId: overlay.tournamentId, deletedAt: null },
        select: {
          id: true,
          participants: {
            where: { deletedAt: null, teamId: { not: null } },
            orderBy: { displayOrder: 'asc' },
            select: { teamId: true, team: { select: { name: true } } },
          },
          events: { orderBy: { sequence: 'asc' } },
        },
      }),
    ]);
    const footballRules = (() => {
      const rules = match.tournament.setting?.rules;
      if (!rules || typeof rules !== 'object') return {};
      const value = (rules as Record<string, unknown>).football;
      return value && typeof value === 'object' ? (value as FootballSettings) : {};
    })();
    const footballEvents = (source: (typeof tournamentMatches)[number]['events']) =>
      source.map(
        (event) =>
          ({
            sequence: event.sequence,
            id: event.id,
            commandId: event.commandId,
            type: event.eventType,
            version: event.eventVersion,
            payload: event.payload as Record<string, unknown>,
            occurredAt: event.occurredAt.toISOString(),
          }) as FootballEvent,
      );
    // Rebuilt from the events on every request so the clock and stats are current, not
    // frozen at the moment the last snapshot was stored.
    const footballState =
      match.sport.code === 'football'
        ? (() => {
            const own = tournamentMatches.find((fixture) => fixture.id === match.id);
            try {
              return projectFootball(
                rebuildFootball(footballEvents(own?.events ?? []), footballRules),
              );
            } catch {
              return (
                (latest?.state as ReturnType<typeof projectFootball> | undefined) ??
                projectFootball(rebuildFootball([], footballRules))
              );
            }
          })()
        : null;
    const cricketRules = cricketSettingsFromRules(match.tournament.setting?.rules);
    const cricketState =
      match.sport.code === 'football'
        ? null
        : project(
            rebuild(
              toCricketEvents(
                tournamentMatches.find((fixture) => fixture.id === match.id)?.events ?? [],
              ),
              cricketRules,
            ),
          );
    const configuration = overlayConfigSchema.parse({
      ...defaultOverlayConfig,
      ...(overlay.configuration as object),
    });
    const assetUrl = (fileId: string | null | undefined) =>
      fileId ? `${this.config.apiUrl}/overlays/${token}/assets/${fileId}` : null;
    const teams = match.participants.slice(0, 2).map((participant, index): OverlayTeam => {
      const team = participant.team;
      const fallback = index === 0 ? configuration.homeColor : configuration.awayColor;
      return {
        id: team?.id ?? null,
        name: team?.name ?? participant.slotLabel ?? `Team ${index + 1}`,
        shortName: team?.shortName ?? team?.name ?? participant.slotLabel ?? `T${index + 1}`,
        color:
          configuration.teamColors &&
          team?.primaryColor &&
          /^#[0-9a-f]{6}$/i.test(team.primaryColor)
            ? team.primaryColor
            : fallback,
        logoUrl: team?.logoFileId
          ? `${this.config.apiUrl}/overlays/${token}/assets/${team.logoFileId}`
          : null,
        side: index === 0 ? 'HOME' : 'AWAY',
        players:
          team?.rosters.map((roster) => ({
            id: roster.player.id,
            name: roster.player.displayName,
            photoUrl: assetUrl(roster.player.profilePhotoFileId),
            shirtNumber:
              roster.shirtNumber ?? (roster.jerseyNumber !== null ? String(roster.jerseyNumber) : null),
            role: roster.roleLabel,
            captain: roster.isCaptain,
            wicketkeeper: roster.isWicketkeeper,
          })) ?? [],
      };
    });
    const standings = new Map<
      string,
      {
        teamId: string;
        name: string;
        played: number;
        won: number;
        lost: number;
        tied: number;
        points: number;
        goalsFor?: number;
        goalsAgainst?: number;
        goalDifference?: number;
      }
    >();
    for (const fixture of tournamentMatches)
      for (const participant of fixture.participants)
        if (participant.teamId && participant.team)
          standings.set(
            participant.teamId,
            standings.get(participant.teamId) ?? {
              teamId: participant.teamId,
              name: participant.team.name,
              played: 0,
              won: 0,
              lost: 0,
              tied: 0,
              points: 0,
            },
          );
    if (match.sport.code === 'football') {
      const projections = tournamentMatches.flatMap((fixture, index) => {
        const homeTeamId = fixture.participants[0]?.teamId;
        const awayTeamId = fixture.participants[1]?.teamId;
        if (!homeTeamId || !awayTeamId) return [];
        return [
          {
            matchId: `overlay-${index}`,
            homeTeamId,
            awayTeamId,
            state: rebuildFootball(footballEvents(fixture.events), footballRules),
          },
        ];
      });
      for (const row of calculateFootballStandings(projections, footballRules)) {
        const value = standings.get(row.teamId);
        if (!value) continue;
        Object.assign(value, {
          played: row.played,
          won: row.won,
          lost: row.lost,
          tied: row.drawn,
          points: row.points,
          goalsFor: row.goalsFor,
          goalsAgainst: row.goalsAgainst,
          goalDifference: row.goalDifference,
        });
      }
    } else
      for (const fixture of tournamentMatches) {
        for (const participant of fixture.participants) {
          if (participant.teamId && participant.team) {
            standings.set(
              participant.teamId,
              standings.get(participant.teamId) ?? {
                teamId: participant.teamId,
                name: participant.team.name,
                played: 0,
                won: 0,
                lost: 0,
                tied: 0,
                points: 0,
              },
            );
          }
        }
        if (fixture.participants.length < 2 || !fixture.events.length) continue;
        const fixtureState = rebuild(toCricketEvents(fixture.events), cricketRules);
        if (!fixtureState.result) continue;
        const home = fixture.participants[0]?.teamId;
        const away = fixture.participants[1]?.teamId;
        if (!home || !away) continue;
        const homeRow = standings.get(home);
        const awayRow = standings.get(away);
        if (!homeRow || !awayRow) continue;
        homeRow.played += 1;
        awayRow.played += 1;
        if (fixtureState.result.tie || fixtureState.result.noResult) {
          homeRow.tied += 1;
          awayRow.tied += 1;
          homeRow.points += 1;
          awayRow.points += 1;
        } else if (fixtureState.result.winner === 'A') {
          homeRow.won += 1;
          awayRow.lost += 1;
          homeRow.points += 2;
        } else if (fixtureState.result.winner === 'B') {
          awayRow.won += 1;
          homeRow.lost += 1;
          awayRow.points += 2;
        }
      }
    const sponsors = Array.isArray(match.tournament.sponsorInfo)
      ? (match.tournament.sponsorInfo as Array<{ name?: string; logoFileId?: string | null }>)
      : [];
    await this.database.overlayAccess.update({
      where: { id: overlay.id },
      data: { lastUsedAt: new Date() },
    });
    const overlayScore = footballState
      ? mapProjectionToOverlayScore('football', footballState)
      : mapProjectionToOverlayScore('cricket', cricketState!);
    // Sponsors come from the tournament settings; any added only to this overlay follow.
    const sponsorList = [
      ...sponsors
        .filter((sponsor) => Boolean(sponsor.name))
        .map((sponsor) => ({
          name: sponsor.name!,
          logoUrl: assetUrl(sponsor.logoFileId ?? null),
        })),
      ...configuration.sponsors.map((sponsor) => ({
        name: sponsor.name || 'Sponsor',
        logoUrl: assetUrl(sponsor.fileId),
      })),
    ];
    if (!sponsorList.length && configuration.sponsorFileId) {
      sponsorList.push({
        name: 'Sponsor',
        logoUrl: `${this.config.apiUrl}/overlays/${token}/assets/${configuration.sponsorFileId}`,
      });
    }
    return {
      overlayId: overlay.id,
      sequence: latest?.sequence ?? 0,
      enabled: overlay.enabled,
      expiresAt: overlay.expiresAt?.toISOString() ?? null,
      configuration,
      match: {
        code: match.code,
        name: match.name,
        roundLabel: match.roundLabel,
        status: match.status,
        tournamentName: match.tournament.name,
        tournamentLogoUrl: assetUrl(
          configuration.tournamentLogoFileId ?? match.tournament.logoFileId,
        ),
        scheduledAt: match.scheduledAt?.toISOString() ?? null,
        venue: match.venue?.name ?? null,
      },
      teams,
      standings: [...standings.values()].sort(
        (left, right) =>
          right.points - left.points || right.won - left.won || left.name.localeCompare(right.name),
      ),
      score: overlayScore,
      sponsor: sponsorList[0] ?? null,
      sponsors: sponsorList,
      generatedAt: new Date().toISOString(),
    };
  }

  async openSession(token: string, clientNonce: string, preview: boolean) {
    const overlay = await this.resolveToken(token);
    const session = await this.database.overlaySession.create({
      data: { overlayId: overlay.id, clientNonce: clientNonce.slice(0, 80), preview },
    });
    return { overlay, sessionId: session.id };
  }

  async asset(token: string, assetId: string) {
    const overlay = await this.resolveToken(token);
    const configuration = overlayConfigSchema.parse({
      ...defaultOverlayConfig,
      ...(overlay.configuration as object),
    });
    const [participants, tournament] = await Promise.all([
      this.database.matchParticipant.findMany({
        where: { matchId: overlay.matchId, deletedAt: null },
        select: {
          team: {
            select: {
              logoFileId: true,
              rosters: {
                where: { tournamentId: overlay.tournamentId, deletedAt: null },
                select: { player: { select: { profilePhotoFileId: true } } },
              },
            },
          },
        },
      }),
      this.database.tournament.findUnique({
        where: { id: overlay.tournamentId },
        select: { logoFileId: true, sponsorInfo: true },
      }),
    ]);
    const tournamentSponsorLogos = Array.isArray(tournament?.sponsorInfo)
      ? (tournament.sponsorInfo as Array<{ logoFileId?: string | null }>).map(
          (sponsor) => sponsor.logoFileId,
        )
      : [];
    const allowedIds = new Set(
      [
        ...tournamentSponsorLogos,
        configuration.sponsorFileId,
        configuration.tournamentLogoFileId,
        tournament?.logoFileId,
        ...configuration.sponsors.map((sponsor) => sponsor.fileId),
        ...participants.flatMap((participant) => [
          participant.team?.logoFileId,
          ...(participant.team?.rosters.map((roster) => roster.player.profilePhotoFileId) ?? []),
        ]),
      ].filter((value): value is string => Boolean(value)),
    );
    if (!allowedIds.has(assetId)) throw this.denied();
    const asset = await this.database.fileAsset.findFirst({
      where: { id: assetId, organizationId: overlay.organizationId, deletedAt: null },
    });
    if (!asset) throw this.denied();
    return { asset, data: await this.storage.get(asset.storageKey) };
  }

  closeSession(sessionId: string) {
    return this.database.overlaySession.updateMany({
      where: { id: sessionId, disconnectedAt: null },
      data: { lastSeenAt: new Date(), disconnectedAt: new Date() },
    });
  }

  private closeOverlaySessions(overlayId: string) {
    const now = new Date();
    return this.database.overlaySession.updateMany({
      where: { overlayId, disconnectedAt: null },
      data: { lastSeenAt: now, disconnectedAt: now },
    });
  }

  private organizerView(overlay: {
    id: string;
    enabled: boolean;
    expiresAt: Date | null;
    tokenHint: string;
    configuration: Prisma.JsonValue;
    createdAt: Date;
    rotatedAt: Date | null;
    lastUsedAt: Date | null;
  }) {
    return {
      id: overlay.id,
      enabled: overlay.enabled,
      expiresAt: overlay.expiresAt,
      tokenHint: overlay.tokenHint,
      configuration: overlayConfigSchema.parse({
        ...defaultOverlayConfig,
        ...(overlay.configuration as object),
      }),
      createdAt: overlay.createdAt,
      rotatedAt: overlay.rotatedAt,
      lastUsedAt: overlay.lastUsedAt,
    };
  }

  private async requiredOrganizerOverlay(
    organizationId: string,
    tournamentId: string,
    matchId: string,
  ) {
    const overlay = await this.database.overlayAccess.findFirst({
      where: { organizationId, tournamentId, matchId, revokedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!overlay) {
      throw new NotFoundException({
        code: 'OVERLAY_NOT_ISSUED',
        message: 'Issue an overlay token first.',
      });
    }
    return overlay;
  }

  private denied() {
    return new ForbiddenException({
      code: 'OVERLAY_ACCESS_DENIED',
      message: 'This overlay is unavailable.',
    });
  }

  private async audit(
    overlayId: string,
    organizationId: string,
    tournamentId: string,
    actorUserId: string,
    action: string,
  ) {
    await this.database.auditLog.create({
      data: {
        organizationId,
        tournamentId,
        actorUserId,
        actorType: 'USER',
        action,
        entityType: 'OVERLAY_ACCESS',
        entityId: overlayId,
        metadata: {},
      },
    });
  }
}
