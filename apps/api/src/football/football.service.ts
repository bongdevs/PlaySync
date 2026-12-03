import { Injectable, NotFoundException } from '@nestjs/common';
import {
  calculatePlayerStatistics,
  calculateStandings,
  project,
  rebuild,
  resolveSettings,
  type FootballEvent,
  type FootballMatchProjection,
  type FootballSettings,
} from '@playsync/football-engine';
import { Prisma } from '@playsync/database';
import { DatabaseService } from '../database/database.service.js';
import { OrganizationService } from '../organizations/organization.service.js';
import type { FootballSettingsInput } from './football.schemas.js';

type SourceMatch = {
  id: string;
  code: string;
  name: string | null;
  roundLabel: string | null;
  status: string;
  scheduledAt: Date | null;
  participants: Array<{
    side: string;
    teamId: string | null;
    team: {
      id: string;
      name: string;
      shortName: string | null;
      primaryColor: string | null;
    } | null;
  }>;
  events: Array<{
    sequence: number;
    id: string;
    commandId: string;
    eventType: string;
    eventVersion: number;
    payload: unknown;
    occurredAt: Date;
  }>;
};

@Injectable()
export class FootballService {
  constructor(
    private readonly database: DatabaseService,
    private readonly organizations: OrganizationService,
  ) {}

  private settings(value: unknown): FootballSettings {
    if (!value || typeof value !== 'object') return {};
    const football = (value as Record<string, unknown>).football;
    return football && typeof football === 'object' ? (football as FootballSettings) : {};
  }

  private state(match: SourceMatch, settings: FootballSettings) {
    try {
      return this.rebuildEvents(match, settings);
    } catch {
      // One corrupt match must not take the whole tournament table down.
      return rebuild([], settings);
    }
  }

  private rebuildEvents(match: SourceMatch, settings: FootballSettings) {
    return rebuild(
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
      settings,
    );
  }

  private projection(
    match: SourceMatch,
    settings: FootballSettings,
  ): FootballMatchProjection | null {
    const homeTeamId = match.participants.find((entry) => entry.side === 'HOME')?.teamId;
    const awayTeamId = match.participants.find((entry) => entry.side === 'AWAY')?.teamId;
    if (!homeTeamId || !awayTeamId) return null;
    return { matchId: match.id, homeTeamId, awayTeamId, state: this.state(match, settings) };
  }

  private async source(tournamentId: string) {
    return this.database.match.findMany({
      where: { tournamentId, deletedAt: null, sport: { code: 'football' } },
      orderBy: [{ scheduledAt: 'asc' }, { code: 'asc' }],
      select: {
        id: true,
        code: true,
        name: true,
        roundLabel: true,
        status: true,
        scheduledAt: true,
        participants: {
          where: { deletedAt: null },
          select: {
            side: true,
            teamId: true,
            team: {
              select: {
                id: true,
                name: true,
                shortName: true,
                primaryColor: true,
              },
            },
          },
        },
        events: {
          orderBy: { sequence: 'asc' },
          select: {
            sequence: true,
            id: true,
            commandId: true,
            eventType: true,
            eventVersion: true,
            payload: true,
            occurredAt: true,
          },
        },
      },
    });
  }

  private async roster(tournamentId: string) {
    return this.database.teamRoster.findMany({
      where: { tournamentId, status: 'ACTIVE', deletedAt: null },
      select: {
        teamId: true,
        shirtNumber: true,
        jerseyNumber: true,
        roleLabel: true,
        isCaptain: true,
        isWicketkeeper: true,
        player: {
          select: { id: true, displayName: true, footballPosition: true, profilePhotoFileId: true },
        },
      },
      orderBy: [{ teamId: 'asc' }, { jerseyNumber: 'asc' }, { shirtNumber: 'asc' }],
    });
  }

  private async build(tournament: {
    id: string;
    name: string;
    slug: string;
    status: string;
    setting: { rules: unknown } | null;
  }) {
    const settings = resolveSettings(this.settings(tournament.setting?.rules));
    const [matches, roster] = await Promise.all([
      this.source(tournament.id),
      this.roster(tournament.id),
    ]);
    const projections = matches
      .map((match) => this.projection(match as SourceMatch, settings))
      .filter((match): match is FootballMatchProjection => Boolean(match));
    const standings = calculateStandings(projections, settings);
    const playerStatistics = calculatePlayerStatistics(projections).map((row) => ({
      ...row,
      player: roster.find((entry) => entry.player.id === row.playerId)?.player ?? null,
      suspensionMatches:
        Math.floor(row.yellowCards / settings.yellowCardsForSuspension) +
        row.redCards * settings.redCardSuspensionMatches,
    }));
    return {
      tournament: {
        id: tournament.id,
        name: tournament.name,
        slug: tournament.slug,
        status: tournament.status,
      },
      settings,
      standings: standings.map((row) => ({
        ...row,
        team:
          matches
            .flatMap((match) => match.participants)
            .find((entry) => entry.teamId === row.teamId)?.team ?? null,
      })),
      topScorers: playerStatistics
        .filter((row) => row.goals > 0)
        .sort((a, b) => b.goals - a.goals || b.assists - a.assists),
      cleanSheets: playerStatistics
        .filter((row) => row.cleanSheets > 0)
        .sort((a, b) => b.cleanSheets - a.cleanSheets),
      discipline: playerStatistics
        .filter((row) => row.yellowCards > 0 || row.redCards > 0)
        .sort((a, b) => b.suspensionMatches - a.suspensionMatches),
      matches: matches.map((match) => {
        const state = this.state(match as SourceMatch, settings);
        return { ...match, events: undefined, state: project(state) };
      }),
      roster,
    };
  }

  async privateSummary(userId: string, organizationId: string, tournamentId: string) {
    await this.organizations.assertPermissions(userId, organizationId, ['fixtures.read']);
    const tournament = await this.database.tournament.findFirst({
      where: { id: tournamentId, organizationId, deletedAt: null, sport: { code: 'football' } },
      select: {
        id: true,
        name: true,
        slug: true,
        status: true,
        setting: { select: { rules: true } },
      },
    });
    if (!tournament) throw this.notFound();
    return this.build(tournament);
  }

  async configure(
    userId: string,
    organizationId: string,
    tournamentId: string,
    input: FootballSettingsInput,
  ) {
    await this.organizations.assertPermissions(userId, organizationId, ['fixtures.manage']);
    const tournament = await this.database.tournament.findFirst({
      where: { id: tournamentId, organizationId, deletedAt: null, sport: { code: 'football' } },
      select: { id: true, setting: { select: { rules: true } } },
    });
    if (!tournament) throw this.notFound();
    const existingRules =
      tournament.setting?.rules && typeof tournament.setting.rules === 'object'
        ? (tournament.setting.rules as Record<string, unknown>)
        : {};
    const definedInput = Object.fromEntries(
      Object.entries(input).filter((entry) => entry[1] !== undefined),
    ) as FootballSettings;
    const football = resolveSettings({ ...this.settings(existingRules), ...definedInput });
    await this.database.tournamentSetting.upsert({
      where: { tournamentId },
      create: {
        organizationId,
        tournamentId,
        rules: { ...existingRules, football } as Prisma.InputJsonValue,
      },
      update: { rules: { ...existingRules, football } as Prisma.InputJsonValue },
    });
    return football;
  }

  async publicSummary(slug: string) {
    const tournament = await this.database.tournament.findFirst({
      where: {
        slug,
        deletedAt: null,
        publishedAt: { not: null },
        visibility: { in: ['PUBLIC', 'UNLISTED'] },
        status: { notIn: ['DRAFT', 'ARCHIVED', 'SUSPENDED'] },
        sport: { code: 'football' },
      },
      select: {
        id: true,
        name: true,
        slug: true,
        status: true,
        setting: { select: { rules: true } },
      },
    });
    if (!tournament) throw this.notFound();
    return this.build(tournament);
  }

  async publicMatch(slug: string, matchId: string) {
    const summary = await this.publicSummary(slug);
    const match = summary.matches.find((entry) => entry.id === matchId);
    if (!match)
      throw new NotFoundException({
        code: 'MATCH_NOT_FOUND',
        message: 'Football match not found.',
      });
    return {
      tournament: summary.tournament,
      settings: summary.settings,
      match,
      roster: summary.roster,
    };
  }

  private notFound() {
    return new NotFoundException({
      code: 'FOOTBALL_TOURNAMENT_NOT_FOUND',
      message: 'Football tournament not found.',
    });
  }
}
