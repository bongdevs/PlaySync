import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  calculatePlayerStatistics,
  calculateStandings,
  deriveMatchOutcome,
  type CricketEvent,
  type TournamentMatchSource,
} from '@playsync/cricket-engine';
import { Prisma } from '@playsync/database';
import { DatabaseService } from '../database/database.service.js';
import { OrganizationService } from '../organizations/organization.service.js';
import { cricketSettingsFromRules, toCricketEvents } from '../common/cricket-rules.js';
import { parseStandingsConfig, type UpdateStandingsConfig } from './statistics.schemas.js';

type MatchRecord = Awaited<ReturnType<StatisticsService['matchesForProjection']>>[number];

@Injectable()
export class StatisticsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly organizations: OrganizationService,
  ) {}

  private async tournament(organizationId: string, tournamentId: string) {
    const tournament = await this.database.tournament.findFirst({
      where: { id: tournamentId, organizationId, deletedAt: null, sport: { code: 'cricket' } },
      include: { setting: true },
    });
    if (!tournament)
      throw new NotFoundException({
        code: 'CRICKET_TOURNAMENT_NOT_FOUND',
        message: 'Cricket tournament not found.',
      });
    return tournament;
  }

  private settings(rules: unknown) {
    return cricketSettingsFromRules(rules);
  }

  private events(record: MatchRecord): CricketEvent[] {
    return toCricketEvents(record.events);
  }

  private source(record: MatchRecord, rules: unknown): TournamentMatchSource {
    const home = record.participants.find((participant) => participant.side === 'HOME')?.teamId;
    const away = record.participants.find((participant) => participant.side === 'AWAY')?.teamId;
    if (!home || !away)
      throw new UnprocessableEntityException({
        code: 'MATCH_PARTICIPANTS_INCOMPLETE',
        message: `Match ${record.code} does not have two assigned teams.`,
      });
    return {
      id: record.id,
      homeTeamId: home,
      awayTeamId: away,
      status: record.status,
      walkoverTeamId: record.walkoverTeamId,
      events: this.events(record),
      settings: this.settings(rules),
      playerOfMatchId: record.cricketResult?.playerOfMatchId ?? null,
    };
  }

  async matchesForProjection(organizationId: string, tournamentId: string) {
    return this.database.match.findMany({
      where: { organizationId, tournamentId, deletedAt: null },
      orderBy: [{ scheduledAt: 'asc' }, { code: 'asc' }],
      include: {
        participants: { where: { deletedAt: null }, orderBy: { displayOrder: 'asc' } },
        events: { orderBy: { sequence: 'asc' } },
        cricketResult: true,
      },
    });
  }

  async configure(
    userId: string,
    organizationId: string,
    tournamentId: string,
    changes: UpdateStandingsConfig,
  ) {
    await this.organizations.assertPermissions(userId, organizationId, ['statistics.manage']);
    const tournament = await this.tournament(organizationId, tournamentId);
    const config = parseStandingsConfig({
      ...parseStandingsConfig(tournament.setting?.standingsConfig),
      ...changes,
    });
    await this.database.tournamentSetting.upsert({
      where: { tournamentId },
      create: { organizationId, tournamentId, standingsConfig: config },
      update: { standingsConfig: config },
    });
    await this.audit(organizationId, tournamentId, userId, 'statistics.configuration_updated', {
      config,
    });
    await this.rebuildInternal(organizationId, tournamentId);
    return { config };
  }

  async confirmResult(
    userId: string,
    organizationId: string,
    tournamentId: string,
    matchId: string,
    playerOfMatchId?: string | null,
  ) {
    await this.organizations.assertPermissions(userId, organizationId, ['statistics.manage']);
    const tournament = await this.tournament(organizationId, tournamentId);
    const match = await this.database.match.findFirst({
      where: { id: matchId, organizationId, tournamentId, deletedAt: null },
      include: {
        participants: { where: { deletedAt: null }, orderBy: { displayOrder: 'asc' } },
        events: { orderBy: { sequence: 'asc' } },
        cricketResult: true,
      },
    });
    if (!match)
      throw new NotFoundException({ code: 'MATCH_NOT_FOUND', message: 'Match not found.' });
    // Without an explicit choice, keep the player of the match the scorer picked.
    if (!playerOfMatchId) {
      const reversed = new Set(
        match.events
          .filter((event) => event.eventType === 'REVERSE_EVENT')
          .map((event) => Number((event.payload as Record<string, unknown>).targetSequence)),
      );
      const picked = [...match.events]
        .reverse()
        .find(
          (event) => event.eventType === 'SET_PLAYER_OF_MATCH' && !reversed.has(event.sequence),
        );
      const player = (picked?.payload as Record<string, unknown> | undefined)?.player;
      playerOfMatchId = typeof player === 'string' && player ? player : null;
    }
    if (playerOfMatchId) {
      const roster = await this.database.teamRoster.findFirst({
        where: {
          organizationId,
          tournamentId,
          playerId: playerOfMatchId,
          deletedAt: null,
          teamId: { in: match.participants.flatMap((item) => (item.teamId ? [item.teamId] : [])) },
        },
      });
      if (!roster)
        throw new UnprocessableEntityException({
          code: 'PLAYER_OF_MATCH_INVALID',
          message: 'Player of the match must be rostered for a participating team.',
        });
    }
    const outcome = deriveMatchOutcome(this.source(match, tournament.setting?.rules));
    if (outcome.kind === 'INCOMPLETE')
      throw new ConflictException({
        code: 'MATCH_RESULT_INCOMPLETE',
        message: outcome.reason,
      });
    const result = await this.database.$transaction(async (tx) => {
      const data = {
        organizationId,
        tournamentId,
        outcome: outcome.kind,
        winnerTeamId: outcome.kind === 'WIN' ? outcome.winnerTeamId : null,
        loserTeamId: outcome.kind === 'WIN' ? outcome.loserTeamId : null,
        playerOfMatchId: playerOfMatchId ?? null,
        isWalkover: outcome.walkover,
        sourceSequence: match.events.at(-1)?.sequence ?? 0,
        confirmedById: userId,
        confirmedAt: new Date(),
      } as const;
      const saved = await tx.cricketMatchResult.upsert({
        where: { matchId },
        create: { matchId, ...data },
        update: data,
      });
      await tx.match.update({
        where: { id: matchId },
        data: { status: 'FINAL', endedAt: new Date() },
      });
      return saved;
    });
    await this.rebuildInternal(organizationId, tournamentId);
    await this.audit(organizationId, tournamentId, userId, 'statistics.match_result_confirmed', {
      matchId,
      outcome: result.outcome,
      sourceSequence: result.sourceSequence,
    });
    return result;
  }

  async rebuild(userId: string, organizationId: string, tournamentId: string) {
    await this.organizations.assertPermissions(userId, organizationId, ['statistics.rebuild']);
    const result = await this.rebuildInternal(organizationId, tournamentId);
    await this.audit(
      organizationId,
      tournamentId,
      userId,
      'statistics.projections_rebuilt',
      result,
    );
    return result;
  }

  private async rebuildInternal(organizationId: string, tournamentId: string) {
    const tournament = await this.tournament(organizationId, tournamentId);
    const matches = await this.matchesForProjection(organizationId, tournamentId);
    const confirmed = matches.filter((match) => match.cricketResult);
    const sources = confirmed.map((match) => this.source(match, tournament.setting?.rules));
    const teamIds = [
      ...new Set(
        matches.flatMap((match) =>
          match.participants.flatMap((participant) =>
            participant.teamId ? [participant.teamId] : [],
          ),
        ),
      ),
    ];
    const config = parseStandingsConfig(tournament.setting?.standingsConfig);
    const standings = calculateStandings(teamIds, sources, config);
    const players = calculatePlayerStatistics(sources);
    const existing = await this.database.cricketTeamStanding.aggregate({
      where: { tournamentId },
      _max: { projectionVersion: true },
    });
    const projectionVersion = (existing._max.projectionVersion ?? 0) + 1;
    const rebuiltAt = new Date();
    await this.database.$transaction(async (tx) => {
      await tx.cricketTeamStanding.deleteMany({ where: { tournamentId } });
      await tx.cricketPlayerStatistic.deleteMany({ where: { tournamentId } });
      if (standings.length)
        await tx.cricketTeamStanding.createMany({
          data: standings.map((row) => ({
            organizationId,
            tournamentId,
            teamId: row.teamId,
            rank: row.rank,
            played: row.played,
            won: row.won,
            lost: row.lost,
            tied: row.tied,
            noResults: row.noResults,
            points: row.points,
            runsFor: row.runsFor,
            runsAgainst: row.runsAgainst,
            legalBallsFor: row.legalBallsFor,
            legalBallsAgainst: row.legalBallsAgainst,
            netRunRate: new Prisma.Decimal(row.nrr),
            runRate: new Prisma.Decimal(row.runRate),
            qualificationStatus: row.qualificationStatus,
            projectionVersion,
            rebuiltAt,
          })),
        });
      if (players.length)
        await tx.cricketPlayerStatistic.createMany({
          data: players.map((row) => ({
            organizationId,
            tournamentId,
            playerId: row.playerId,
            teamId: row.teamId,
            matches: row.matches,
            runs: row.runs,
            innings: row.innings,
            notOuts: row.notOuts,
            highestScore: row.highestScore,
            battingAverage:
              row.battingAverage === null ? null : new Prisma.Decimal(row.battingAverage),
            battingStrikeRate: new Prisma.Decimal(row.strikeRate),
            fours: row.fours,
            sixes: row.sixes,
            wickets: row.wickets,
            bowlingAverage:
              row.bowlingAverage === null ? null : new Prisma.Decimal(row.bowlingAverage),
            economy: new Prisma.Decimal(row.economy),
            bowlingStrikeRate:
              row.bowlingStrikeRate === null ? null : new Prisma.Decimal(row.bowlingStrikeRate),
            bestBowlingWickets: row.bestBowlingWickets,
            bestBowlingRuns: row.bestBowlingRuns,
            maidens: row.maidens,
            catches: row.catches,
            stumpings: row.stumpings,
            runOuts: row.runOuts,
            playerOfMatchAwards: row.playerOfMatchAwards,
            ballsFaced: row.ballsFaced,
            ballsBowled: row.ballsBowled,
            runsConceded: row.runsConceded,
            projectionVersion,
            rebuiltAt,
          })),
        });
    });
    return {
      projectionVersion,
      rebuiltAt,
      confirmedMatches: confirmed.length,
      standings: standings.length,
      players: players.length,
    };
  }

  async privateSummary(userId: string, organizationId: string, tournamentId: string) {
    await this.organizations.assertPermissions(userId, organizationId, ['statistics.read']);
    await this.tournament(organizationId, tournamentId);
    return this.summary({ id: tournamentId });
  }

  async publicSummary(slug: string) {
    const tournament = await this.publicTournament(slug);
    return this.summary({ id: tournament.id });
  }

  private async summary(where: { id: string }) {
    const [tournament, standings, players, outcome, results, roster] = await Promise.all([
      this.database.tournament.findUniqueOrThrow({
        where,
        select: { id: true, name: true, slug: true, status: true, setting: true },
      }),
      this.database.cricketTeamStanding.findMany({
        where: { tournamentId: where.id },
        orderBy: { rank: 'asc' },
        include: { team: { select: { id: true, name: true, shortName: true, logoFileId: true } } },
      }),
      this.database.cricketPlayerStatistic.findMany({
        where: { tournamentId: where.id },
        orderBy: [{ runs: 'desc' }, { wickets: 'desc' }],
        include: {
          player: { select: { id: true, displayName: true, profilePhotoFileId: true } },
          team: { select: { id: true, name: true, shortName: true } },
        },
      }),
      this.database.cricketTournamentOutcome.findUnique({
        where: { tournamentId: where.id },
        include: {
          winnerTeam: { select: { id: true, name: true, shortName: true } },
          runnerUpTeam: { select: { id: true, name: true, shortName: true } },
        },
      }),
      this.database.cricketMatchResult.findMany({
        where: { tournamentId: where.id },
        orderBy: { confirmedAt: 'desc' },
        include: {
          winnerTeam: { select: { id: true, name: true, shortName: true } },
          loserTeam: { select: { id: true, name: true, shortName: true } },
          playerOfMatch: { select: { id: true, displayName: true } },
        },
      }),
      this.database.teamRoster.findMany({
        where: { tournamentId: where.id, status: 'ACTIVE', deletedAt: null },
        orderBy: { player: { displayName: 'asc' } },
        select: {
          teamId: true,
          player: { select: { id: true, displayName: true } },
        },
      }),
    ]);
    return {
      tournament,
      config: parseStandingsConfig(tournament.setting?.standingsConfig),
      standings,
      players,
      leaderboards: {
        // Only players who batted or bowled: a squad member who never bowled is not a 0/0 bowler.
        batting: players
          .filter((row) => row.innings > 0)
          .sort((a, b) => b.runs - a.runs)
          .slice(0, 25),
        bowling: players
          .filter((row) => row.ballsBowled > 0)
          .sort((a, b) => b.wickets - a.wickets || Number(a.economy) - Number(b.economy))
          .slice(0, 25),
        fielding: [...players]
          .sort(
            (a, b) => b.catches + b.stumpings + b.runOuts - (a.catches + a.stumpings + a.runOuts),
          )
          .slice(0, 25),
      },
      outcome,
      results,
      roster,
    };
  }

  async publicTeam(slug: string, teamId: string) {
    const tournament = await this.publicTournament(slug);
    const standing = await this.database.cricketTeamStanding.findUnique({
      where: { tournamentId_teamId: { tournamentId: tournament.id, teamId } },
      include: { team: true },
    });
    if (!standing)
      throw new NotFoundException({ code: 'TEAM_NOT_FOUND', message: 'Team not found.' });
    const [players, matches] = await Promise.all([
      this.database.cricketPlayerStatistic.findMany({
        where: { tournamentId: tournament.id, teamId },
        orderBy: [{ runs: 'desc' }, { wickets: 'desc' }],
        include: { player: true },
      }),
      this.database.cricketMatchResult.findMany({
        where: {
          tournamentId: tournament.id,
          match: { participants: { some: { teamId, deletedAt: null } } },
        },
        orderBy: { confirmedAt: 'desc' },
        include: {
          match: {
            select: {
              id: true,
              code: true,
              name: true,
              participants: {
                where: { deletedAt: null },
                select: { side: true, team: { select: { id: true, name: true, shortName: true } } },
              },
            },
          },
          playerOfMatch: { select: { id: true, displayName: true } },
        },
      }),
    ]);
    return { tournament, standing, players, matches };
  }

  async publicPlayer(slug: string, playerId: string) {
    const tournament = await this.publicTournament(slug);
    const current = await this.database.cricketPlayerStatistic.findUnique({
      where: { tournamentId_playerId: { tournamentId: tournament.id, playerId } },
      include: { player: true, team: true },
    });
    if (!current)
      throw new NotFoundException({ code: 'PLAYER_NOT_FOUND', message: 'Player not found.' });
    const history = await this.database.cricketPlayerStatistic.findMany({
      where: {
        playerId,
        tournament: {
          publishedAt: { not: null },
          visibility: { in: ['PUBLIC', 'UNLISTED'] },
          status: { notIn: ['DRAFT', 'ARCHIVED', 'SUSPENDED'] },
        },
      },
      orderBy: { rebuiltAt: 'desc' },
      include: { tournament: { select: { id: true, name: true, slug: true } }, team: true },
    });
    const totals = history.reduce(
      (total, row) => ({
        matches: total.matches + row.matches,
        runs: total.runs + row.runs,
        innings: total.innings + row.innings,
        notOuts: total.notOuts + row.notOuts,
        wickets: total.wickets + row.wickets,
        catches: total.catches + row.catches,
        stumpings: total.stumpings + row.stumpings,
        runOuts: total.runOuts + row.runOuts,
        playerOfMatchAwards: total.playerOfMatchAwards + row.playerOfMatchAwards,
        ballsFaced: total.ballsFaced + row.ballsFaced,
        ballsBowled: total.ballsBowled + row.ballsBowled,
        runsConceded: total.runsConceded + row.runsConceded,
      }),
      {
        matches: 0,
        runs: 0,
        innings: 0,
        notOuts: 0,
        wickets: 0,
        catches: 0,
        stumpings: 0,
        runOuts: 0,
        playerOfMatchAwards: 0,
        ballsFaced: 0,
        ballsBowled: 0,
        runsConceded: 0,
      },
    );
    const outs = totals.innings - totals.notOuts;
    return {
      tournament,
      current,
      history,
      career: {
        ...totals,
        battingAverage: outs ? totals.runs / outs : null,
        strikeRate: totals.ballsFaced ? (totals.runs * 100) / totals.ballsFaced : 0,
        bowlingAverage: totals.wickets ? totals.runsConceded / totals.wickets : null,
        economy: totals.ballsBowled ? (totals.runsConceded * 6) / totals.ballsBowled : 0,
        bowlingStrikeRate: totals.wickets ? totals.ballsBowled / totals.wickets : null,
      },
    };
  }

  async complete(userId: string, organizationId: string, tournamentId: string) {
    await this.organizations.assertPermissions(userId, organizationId, ['statistics.manage']);
    await this.rebuildInternal(organizationId, tournamentId);
    const matches = await this.matchesForProjection(organizationId, tournamentId);
    const pending = matches.filter(
      (match) => !['CANCELLED', 'POSTPONED'].includes(match.status) && !match.cricketResult,
    );
    if (!matches.length || pending.length)
      throw new ConflictException({
        code: 'TOURNAMENT_RESULTS_INCOMPLETE',
        message: 'Every playable match must have a confirmed result.',
        pendingMatchIds: pending.map((match) => match.id),
      });
    const final = [...matches]
      .reverse()
      .find(
        (match) =>
          /^final$/i.test(match.roundLabel?.trim() ?? '') && match.cricketResult?.outcome === 'WIN',
      );
    const standings = await this.database.cricketTeamStanding.findMany({
      where: { tournamentId },
      orderBy: { rank: 'asc' },
      take: 2,
    });
    const winnerTeamId = final?.cricketResult?.winnerTeamId ?? standings[0]?.teamId;
    const runnerUpTeamId = final?.cricketResult?.loserTeamId ?? standings[1]?.teamId;
    if (!winnerTeamId || !runnerUpTeamId || winnerTeamId === runnerUpTeamId)
      throw new ConflictException({
        code: 'TOURNAMENT_PODIUM_UNAVAILABLE',
        message: 'Winner and runner-up cannot be derived from confirmed results.',
      });
    const outcome = await this.database.$transaction(async (tx) => {
      const saved = await tx.cricketTournamentOutcome.upsert({
        where: { tournamentId },
        create: {
          organizationId,
          tournamentId,
          winnerTeamId,
          runnerUpTeamId,
          completedById: userId,
        },
        update: { winnerTeamId, runnerUpTeamId, completedById: userId, completedAt: new Date() },
      });
      await tx.tournament.update({
        where: { id: tournamentId },
        data: { status: 'COMPLETED', endsAt: new Date() },
      });
      return saved;
    });
    await this.audit(organizationId, tournamentId, userId, 'statistics.tournament_completed', {
      winnerTeamId,
      runnerUpTeamId,
    });
    return outcome;
  }

  async csv(userId: string, organizationId: string, tournamentId: string) {
    const summary = await this.privateSummary(userId, organizationId, tournamentId);
    const escape = (value: unknown) => {
      const text =
        value === null || value === undefined
          ? ''
          : value instanceof Prisma.Decimal
            ? value.toString()
            : typeof value === 'string' ||
                typeof value === 'number' ||
                typeof value === 'boolean' ||
                typeof value === 'bigint'
              ? String(value)
              : JSON.stringify(value);
      return `"${text.replaceAll('"', '""')}"`;
    };
    const lines = [
      [
        'rank',
        'team',
        'played',
        'wins',
        'losses',
        'ties',
        'no_results',
        'points',
        'runs_for',
        'runs_against',
        'legal_balls_for',
        'legal_balls_against',
        'net_run_rate',
        'qualification',
      ].join(','),
      ...summary.standings.map((row) =>
        [
          row.rank,
          row.team.name,
          row.played,
          row.won,
          row.lost,
          row.tied,
          row.noResults,
          row.points,
          row.runsFor,
          row.runsAgainst,
          row.legalBallsFor,
          row.legalBallsAgainst,
          row.netRunRate,
          row.qualificationStatus,
        ]
          .map(escape)
          .join(','),
      ),
      '',
      [
        'player',
        'team',
        'matches',
        'runs',
        'innings',
        'not_outs',
        'highest_score',
        'average',
        'strike_rate',
        'fours',
        'sixes',
        'wickets',
        'bowling_average',
        'economy',
        'bowling_strike_rate',
        'best_bowling',
        'maidens',
        'catches',
        'stumpings',
        'run_outs',
      ].join(','),
      ...summary.players.map((row) =>
        [
          row.player.displayName,
          row.team?.name,
          row.matches,
          row.runs,
          row.innings,
          row.notOuts,
          row.highestScore,
          row.battingAverage,
          row.battingStrikeRate,
          row.fours,
          row.sixes,
          row.wickets,
          row.bowlingAverage,
          row.economy,
          row.bowlingStrikeRate,
          `${row.bestBowlingWickets}/${row.bestBowlingRuns}`,
          row.maidens,
          row.catches,
          row.stumpings,
          row.runOuts,
        ]
          .map(escape)
          .join(','),
      ),
    ];
    return `\uFEFF${lines.join('\r\n')}`;
  }

  private async publicTournament(slug: string) {
    const tournament = await this.database.tournament.findFirst({
      where: {
        slug,
        deletedAt: null,
        publishedAt: { not: null },
        visibility: { in: ['PUBLIC', 'UNLISTED'] },
        status: { notIn: ['DRAFT', 'ARCHIVED', 'SUSPENDED'] },
        sport: { code: 'cricket' },
      },
      select: { id: true, name: true, slug: true, status: true },
    });
    if (!tournament)
      throw new NotFoundException({
        code: 'CRICKET_TOURNAMENT_NOT_FOUND',
        message: 'Cricket tournament not found.',
      });
    return tournament;
  }

  private audit(
    organizationId: string,
    tournamentId: string,
    userId: string,
    action: string,
    after: unknown,
  ) {
    return this.database.auditLog.create({
      data: {
        organizationId,
        tournamentId,
        actorUserId: userId,
        actorType: 'USER',
        action,
        entityType: 'CRICKET_STATISTICS',
        entityId: tournamentId,
        after: after as Prisma.InputJsonValue,
      },
    });
  }
}
