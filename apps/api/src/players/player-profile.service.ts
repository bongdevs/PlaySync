import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { getApiConfig } from '@playsync/config';
import { Prisma } from '@playsync/database';
import { rebuild, type FootballEvent, type FootballSettings } from '@playsync/football-engine';
import { randomUUID } from 'node:crypto';
import { cricketSettingsFromRules, toCricketEvents } from '../common/cricket-rules.js';
import { DatabaseService } from '../database/database.service.js';
import { StorageProvider } from '../infrastructure/storage.provider.js';
import { matchesDeclaredFileType } from '../security/file-signature.js';
import type {
  CreateProfileInput,
  PublicSearchInput,
  UpdateProfileInput,
} from './player-profile.schemas.js';
import {
  byTournament,
  cricketCareer,
  cricketLine,
  footballCareer,
  footballLine,
  parseProfileCode,
  randomProfileDigits,
  sportPrefix,
  type CricketLine,
  type FootballLine,
  type MatchContext,
} from './player-profile.stats.js';

/** Tournaments whose results anyone may see; matches the public tournament pages. */
export const publicTournamentWhere: Prisma.TournamentWhereInput = {
  deletedAt: null,
  publishedAt: { not: null },
  visibility: { in: ['PUBLIC', 'UNLISTED'] },
  status: { notIn: ['DRAFT', 'ARCHIVED', 'SUSPENDED'] },
};

const profileSelect = {
  id: true,
  code: true,
  displayName: true,
  nameBn: true,
  city: true,
  country: true,
  birthYear: true,
  bio: true,
  primaryRole: true,
  battingStyle: true,
  bowlingStyle: true,
  preferredFoot: true,
  preferredNumber: true,
  contactPhone: true,
  contactWhatsapp: true,
  contactEmail: true,
  facebookUrl: true,
  photoKey: true,
  createdAt: true,
  updatedAt: true,
  sport: { select: { code: true, name: true } },
} satisfies Prisma.PlayerProfileSelect;

type ProfileRow = Prisma.PlayerProfileGetPayload<{ select: typeof profileSelect }>;

/** Prisma rejects explicit undefined; drop keys the caller did not send. */
function defined<T extends Record<string, unknown>>(value: T) {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as {
    [K in keyof T]: Exclude<T[K], undefined>;
  };
}

const teamSelect = { id: true, name: true, shortName: true, primaryColor: true } as const;

@Injectable()
export class PlayerProfileService {
  private readonly config = getApiConfig();

  constructor(
    private readonly database: DatabaseService,
    private readonly storage: StorageProvider,
  ) {}

  /** Public shape: never the storage key, only whether a photo exists and its cache key. */
  present({ photoKey, sport, ...profile }: ProfileRow) {
    return {
      ...profile,
      sport: sport.code.toLowerCase(),
      sportName: sport.name,
      photoVersion: photoKey ? profile.updatedAt.getTime() : null,
    };
  }

  private notFound() {
    return new NotFoundException({
      code: 'PLAYER_PROFILE_NOT_FOUND',
      message: 'Player not found.',
    });
  }

  private async newCode(sportCode: string) {
    for (let attempt = 0; attempt < 12; attempt++) {
      const digits = randomProfileDigits();
      const taken = await this.database.playerProfile.count({
        where: { code: { endsWith: `-${digits}` } },
      });
      if (!taken) return `${sportPrefix(sportCode)}-${digits}`;
    }
    throw new ConflictException({
      code: 'PLAYER_PROFILE_CODE_EXHAUSTED',
      message: 'Could not reserve a player ID. Try again.',
    });
  }

  // ---- the signed-in user's own profiles ----

  async mine(userId: string) {
    const rows = await this.database.playerProfile.findMany({
      where: { userId, deletedAt: null },
      select: { ...profileSelect, _count: { select: { players: true } } },
      orderBy: { createdAt: 'asc' },
    });
    return {
      items: rows.map(({ _count, ...row }) => ({
        ...this.present(row),
        linkedTeams: _count.players,
      })),
    };
  }

  async create(userId: string, input: CreateProfileInput) {
    const sport = await this.database.sport.findFirst({
      where: { code: input.sport, status: 'ACTIVE' },
      select: { id: true, code: true },
    });
    if (!sport)
      throw new BadRequestException({ code: 'SPORT_UNAVAILABLE', message: 'Sport unavailable.' });
    const existing = await this.database.playerProfile.findUnique({
      where: { userId_sportId: { userId, sportId: sport.id } },
    });
    if (existing && !existing.deletedAt)
      throw new ConflictException({
        code: 'PLAYER_PROFILE_EXISTS',
        message: `You already have a ${input.sport} profile (${existing.code}).`,
      });
    const data = defined({ ...input, sport: undefined });
    // A profile that was removed comes back with its old ID, so links from teams still work.
    const row = existing
      ? await this.database.playerProfile.update({
          where: { id: existing.id },
          data: { ...data, deletedAt: null },
          select: profileSelect,
        })
      : await this.database.playerProfile.create({
          data: { ...data, userId, sportId: sport.id, code: await this.newCode(sport.code) },
          select: profileSelect,
        });
    return this.present(row);
  }

  private async owned(userId: string, profileId: string) {
    const row = await this.database.playerProfile.findFirst({
      where: { id: profileId, userId, deletedAt: null },
      select: { ...profileSelect, userId: true },
    });
    if (!row) throw this.notFound();
    return row;
  }

  async update(userId: string, profileId: string, input: UpdateProfileInput) {
    const current = await this.owned(userId, profileId);
    const roles =
      current.sport.code.toLowerCase() === 'football'
        ? ['GOALKEEPER', 'DEFENDER', 'MIDFIELDER', 'FORWARD']
        : ['BATTER', 'BOWLER', 'ALL_ROUNDER', 'WICKETKEEPER'];
    if (input.primaryRole && !roles.includes(input.primaryRole))
      throw new BadRequestException({
        code: 'PLAYER_ROLE_INVALID',
        message: 'Choose a role for this sport.',
      });
    const row = await this.database.playerProfile.update({
      where: { id: profileId },
      data: defined(input),
      select: profileSelect,
    });
    // Teams that already use this profile show the player's chosen name.
    if (input.displayName)
      await this.database.player.updateMany({
        where: { profileId, deletedAt: null },
        data: { displayName: input.displayName },
      });
    return this.present(row);
  }

  async remove(userId: string, profileId: string) {
    await this.owned(userId, profileId);
    await this.database.playerProfile.update({
      where: { id: profileId },
      data: { deletedAt: new Date() },
    });
    return { deleted: true };
  }

  async uploadPhoto(userId: string, profileId: string, file: Express.Multer.File | undefined) {
    const current = await this.owned(userId, profileId);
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
    const extension = file.mimetype === 'image/jpeg' ? 'jpg' : file.mimetype.split('/')[1];
    const key = `player-profiles/${profileId}/${randomUUID()}.${extension}`;
    await this.storage.put(key, file.buffer, file.mimetype);
    const row = await this.database.playerProfile.update({
      where: { id: profileId },
      data: { photoKey: key, photoContentType: file.mimetype },
      select: profileSelect,
    });
    if (current.photoKey) await this.storage.delete(current.photoKey).catch(() => undefined);
    return this.present(row);
  }

  // ---- public ----

  async photo(code: string) {
    const row = await this.database.playerProfile.findFirst({
      where: { code, deletedAt: null },
      select: { photoKey: true, photoContentType: true },
    });
    if (!row?.photoKey) throw this.notFound();
    return {
      contentType: row.photoContentType ?? 'image/jpeg',
      data: await this.storage.get(row.photoKey),
    };
  }

  /** Name or ID search shared by the public list and the squad builder. */
  searchWhere(q: string | undefined, sport: string | undefined): Prisma.PlayerProfileWhereInput {
    const where: Prisma.PlayerProfileWhereInput = {
      deletedAt: null,
      ...(sport ? { sport: { code: sport } } : {}),
    };
    if (!q) return where;
    const code = parseProfileCode(q);
    if (code)
      return {
        ...where,
        code: code.prefix ? `${code.prefix}-${code.digits}` : { endsWith: `-${code.digits}` },
      };
    return {
      ...where,
      OR: [
        { displayName: { contains: q, mode: 'insensitive' } },
        { nameBn: { contains: q, mode: 'insensitive' } },
        { city: { contains: q, mode: 'insensitive' } },
      ],
    };
  }

  async publicList(query: PublicSearchInput) {
    const where = this.searchWhere(query.q, query.sport);
    const [total, rows] = await Promise.all([
      this.database.playerProfile.count({ where }),
      this.database.playerProfile.findMany({
        where,
        select: {
          ...profileSelect,
          players: {
            where: { deletedAt: null },
            select: {
              rosters: {
                where: { deletedAt: null, tournament: publicTournamentWhere },
                select: { tournamentId: true, team: { select: teamSelect } },
                orderBy: { createdAt: 'desc' },
              },
            },
          },
        },
        orderBy: [{ updatedAt: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);
    return {
      total,
      page: query.page,
      pageSize: query.pageSize,
      items: rows.map(({ players, ...row }) => {
        const rosters = players.flatMap((player) => player.rosters);
        return {
          ...this.present(row),
          tournaments: new Set(rosters.map((entry) => entry.tournamentId)).size,
          latestTeam: rosters[0]?.team ?? null,
        };
      }),
    };
  }

  async publicProfile(code: string) {
    const row = await this.database.playerProfile.findFirst({
      where: { code, deletedAt: null },
      select: { ...profileSelect, players: { where: { deletedAt: null }, select: { id: true } } },
    });
    if (!row) throw this.notFound();
    const { players, ...profile } = row;
    const playerIds = new Set(players.map((player) => player.id));
    const sport = profile.sport.code.toLowerCase();
    const rosters = playerIds.size
      ? await this.database.teamRoster.findMany({
          where: {
            playerId: { in: [...playerIds] },
            deletedAt: null,
            tournament: publicTournamentWhere,
          },
          select: {
            tournamentId: true,
            teamId: true,
            shirtNumber: true,
            jerseyNumber: true,
            isCaptain: true,
            tournament: { select: { name: true, slug: true, status: true, startsAt: true } },
            team: { select: teamSelect },
          },
        })
      : [];
    const lines = await this.matchLines(sport, playerIds, rosters);
    const ordered = [...lines].sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));
    const career =
      sport === 'football'
        ? footballCareer(ordered as FootballLine[])
        : cricketCareer(ordered as CricketLine[]);
    const tournaments =
      sport === 'football'
        ? byTournament(ordered as FootballLine[], footballCareer)
        : byTournament(ordered as CricketLine[], cricketCareer);
    return {
      profile: this.present(profile),
      career,
      tournaments: tournaments.reverse(),
      teams: rosters
        .sort((a, b) =>
          (b.tournament.startsAt?.toISOString() ?? '').localeCompare(
            a.tournament.startsAt?.toISOString() ?? '',
          ),
        )
        .map((entry) => ({
          tournament: {
            name: entry.tournament.name,
            slug: entry.tournament.slug,
            status: entry.tournament.status,
          },
          team: entry.team,
          number: entry.jerseyNumber ?? entry.shirtNumber,
          isCaptain: entry.isCaptain,
        })),
      matches: ordered.reverse(),
    };
  }

  /** Every finished public match this profile played, as one line per match. */
  private async matchLines(
    sport: string,
    playerIds: ReadonlySet<string>,
    rosters: Array<{ tournamentId: string; teamId: string }>,
  ): Promise<Array<CricketLine | FootballLine>> {
    if (!rosters.length) return [];
    const matches = await this.database.match.findMany({
      where: {
        deletedAt: null,
        visibility: { in: ['PUBLIC', 'UNLISTED'] },
        status: { in: ['COMPLETED', 'FINAL'] },
        OR: rosters.map((entry) => ({
          tournamentId: entry.tournamentId,
          participants: { some: { teamId: entry.teamId, deletedAt: null } },
        })),
      },
      orderBy: [{ endedAt: 'asc' }, { scheduledAt: 'asc' }],
      take: 400,
      include: {
        participants: {
          where: { deletedAt: null },
          select: { side: true, teamId: true, team: { select: teamSelect } },
        },
        events: { orderBy: { sequence: 'asc' } },
        cricketResult: { select: { playerOfMatchId: true } },
        tournament: { select: { name: true, slug: true, setting: { select: { rules: true } } } },
      },
    });
    const lines: Array<CricketLine | FootballLine> = [];
    for (const match of matches) {
      const home = match.participants.find((entry) => entry.side === 'HOME');
      const away = match.participants.find((entry) => entry.side === 'AWAY');
      if (!home?.team || !away?.team || !home.teamId || !away.teamId) continue;
      const mine = rosters.find(
        (entry) =>
          entry.tournamentId === match.tournamentId &&
          (entry.teamId === home.teamId || entry.teamId === away.teamId),
      );
      if (!mine) continue;
      const side = mine.teamId === home.teamId ? 'HOME' : 'AWAY';
      const context: MatchContext = {
        matchId: match.id,
        matchCode: match.code,
        date: (match.endedAt ?? match.startedAt ?? match.scheduledAt)?.toISOString() ?? null,
        tournament: { name: match.tournament.name, slug: match.tournament.slug },
        team: side === 'HOME' ? home.team : away.team,
        opponent: side === 'HOME' ? away.team : home.team,
        side,
      };
      try {
        const line =
          sport === 'football'
            ? footballLine(
                {
                  matchId: match.id,
                  homeTeamId: home.teamId,
                  awayTeamId: away.teamId,
                  state: rebuild(
                    match.events.map(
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
                    ),
                    footballSettings(match.tournament.setting?.rules),
                  ),
                },
                playerIds,
                context,
              )
            : cricketLine(
                {
                  id: match.id,
                  homeTeamId: home.teamId,
                  awayTeamId: away.teamId,
                  status: match.status,
                  walkoverTeamId: match.walkoverTeamId,
                  events: toCricketEvents(match.events),
                  settings: cricketSettingsFromRules(match.tournament.setting?.rules),
                  playerOfMatchId: match.cricketResult?.playerOfMatchId ?? null,
                },
                playerIds,
                context,
              );
        if (line) lines.push(line);
      } catch {
        // A match whose events no longer replay must not hide the rest of the career.
      }
    }
    return lines;
  }
}

function footballSettings(rules: unknown): FootballSettings {
  if (!rules || typeof rules !== 'object') return {};
  const football = (rules as Record<string, unknown>).football;
  return football && typeof football === 'object' ? (football as FootballSettings) : {};
}
