import { describe, expect, it } from 'vitest';
import {
  calculatePlayerStatistics,
  calculateStandings,
  createInitialState,
  rebuild,
  reduce,
  visibleClockSeconds,
  type FootballEvent,
  type FootballEventType,
} from './index.js';

const home = Array.from({ length: 12 }, (_, index) => `home-${index + 1}`);
const away = Array.from({ length: 12 }, (_, index) => `away-${index + 1}`);
const at = (
  sequence: number,
  type: FootballEventType,
  payload: Record<string, unknown> = {},
  second = sequence,
) =>
  ({
    sequence,
    id: `event-${sequence}`,
    commandId: `command-${sequence}`,
    type,
    version: 1,
    payload,
    occurredAt: new Date(second * 1000).toISOString(),
  }) satisfies FootballEvent;
const base = () => [
  at(1, 'CONFIRM_LINEUP', { side: 'HOME', starters: home.slice(0, 11), substitutes: [home[11]] }),
  at(2, 'CONFIRM_LINEUP', { side: 'AWAY', starters: away.slice(0, 11), substitutes: [away[11]] }),
  at(3, 'START_MATCH'),
  at(4, 'START_FIRST_HALF', {}, 10),
];

describe('football engine', () => {
  it('calculates a running clock from the authoritative segment without per-second events', () => {
    const state = rebuild(base());
    expect(state.clock.segments).toHaveLength(1);
    expect(visibleClockSeconds(state, 70_000)).toBe(60);
  });

  it('restores a paused clock without advancing after restart', () => {
    const state = rebuild([...base(), at(5, 'PAUSE_CLOCK', {}, 70)]);
    expect(state.clock.elapsedSeconds).toBe(60);
    expect(visibleClockSeconds(state, 600_000)).toBe(60);
    expect(state.clock.segments[0]?.stoppedAt).toBeDefined();
  });

  it('resumes from the stored elapsed second using a new segment', () => {
    const state = rebuild([
      ...base(),
      at(5, 'PAUSE_CLOCK', {}, 70),
      at(6, 'RESUME_CLOCK', {}, 100),
    ]);
    expect(state.clock.segments).toHaveLength(2);
    expect(state.clock.segments[1]?.startSecond).toBe(60);
    expect(visibleClockSeconds(state, 130_000)).toBe(90);
  });

  it('stores added time without manufacturing clock tick events', () => {
    const state = rebuild([...base(), at(5, 'SET_ADDED_TIME', { minutes: 4 })]);
    expect(state.clock.addedTime.FIRST_HALF).toBe(4);
    expect(state.clock.segments).toHaveLength(1);
  });

  it('cancels and corrects source events deterministically', () => {
    const events = [
      ...base(),
      at(5, 'RECORD_GOAL', { side: 'HOME', playerId: home[0] }, 80),
      at(6, 'CORRECT_EVENT', {
        targetSequence: 5,
        replacementType: 'RECORD_GOAL',
        replacementPayload: { side: 'AWAY', playerId: away[0] },
      }),
    ];
    expect(rebuild(events).score).toEqual({ HOME: 0, AWAY: 1 });
    expect(rebuild([...events, at(7, 'CANCEL_EVENT', { targetSequence: 5 })]).score).toEqual({
      HOME: 0,
      AWAY: 0,
    });
  });

  it('rebuilds the clock when a pause event is cancelled', () => {
    const state = rebuild([
      ...base(),
      at(5, 'PAUSE_CLOCK', {}, 70),
      at(6, 'CANCEL_EVENT', { targetSequence: 5 }, 80),
    ]);
    expect(state.clock.running).toBe(true);
    expect(visibleClockSeconds(state, 100_000)).toBe(90);
  });

  it('turns a second yellow into a red card', () => {
    const state = rebuild([
      ...base(),
      at(5, 'GIVE_YELLOW_CARD', { side: 'HOME', playerId: home[2] }),
      at(6, 'GIVE_SECOND_YELLOW', { side: 'HOME', playerId: home[2] }),
    ]);
    expect(state.yellowCards[home[2]!]).toBe(2);
    expect(state.sentOff).toContain(home[2]);
    expect(state.cards[1]?.payload.color).toBe('RED');
  });

  it('supports extra time with authoritative clock offsets', () => {
    const state = rebuild([
      ...base(),
      at(5, 'END_FIRST_HALF', {}, 2_710),
      at(6, 'START_SECOND_HALF', {}, 3_000),
      at(7, 'END_SECOND_HALF', {}, 5_700),
      at(8, 'START_EXTRA_TIME', {}, 5_800),
    ]);
    expect(state.phase).toBe('EXTRA_TIME_FIRST');
    expect(state.clock.elapsedSeconds).toBe(5_400);
    expect(visibleClockSeconds(state, 5_860_000)).toBe(5_460);
  });

  it('requires a shootout winner before completion', () => {
    const beforeShootout = [
      ...base(),
      at(5, 'END_FIRST_HALF', {}, 2_710),
      at(6, 'START_SECOND_HALF', {}, 3_000),
      at(7, 'END_SECOND_HALF', {}, 5_700),
      at(8, 'START_PENALTY_SHOOTOUT', {}, 5_800),
    ];
    expect(() => reduce(rebuild(beforeShootout), at(9, 'COMPLETE_MATCH'))).toThrow(
      'Shootout is still tied',
    );
    const completed = rebuild([
      ...beforeShootout,
      at(9, 'RECORD_SHOOTOUT_ATTEMPT', { side: 'HOME', playerId: home[0], scored: true }),
      at(10, 'RECORD_SHOOTOUT_ATTEMPT', { side: 'AWAY', playerId: away[0], scored: false }),
      at(11, 'COMPLETE_MATCH'),
    ]);
    expect(completed.result).toMatchObject({ winner: 'HOME', decidedBy: 'PENALTIES' });
    expect(completed.shootout).toEqual({
      HOME: { scored: 1, attempts: 1 },
      AWAY: { scored: 0, attempts: 1 },
    });
    expect(
      calculateStandings([
        { matchId: 'shootout', homeTeamId: 'home', awayTeamId: 'away', state: completed },
      ])[0],
    ).toMatchObject({ teamId: 'home', won: 1, points: 3, goalDifference: 0 });
  });

  it('enforces lineup, squad, substitution, and card rules', () => {
    expect(() =>
      reduce(
        createInitialState(),
        at(1, 'CONFIRM_LINEUP', { side: 'HOME', starters: home.slice(0, 10) }),
      ),
    ).toThrow('11 starters');
    const substituted = rebuild([
      ...base(),
      at(5, 'SUBSTITUTE_PLAYER', {
        side: 'HOME',
        playerOutId: home[0],
        playerInId: home[11],
      }),
    ]);
    expect(substituted.lineups.HOME?.starters).toContain(home[11]);
  });

  it('calculates points, goal difference, top scorer, and clean sheets', () => {
    const completed = rebuild([
      ...base(),
      at(5, 'RECORD_GOAL', { side: 'HOME', playerId: home[0] }),
      at(6, 'END_FIRST_HALF', {}, 2_710),
      at(7, 'START_SECOND_HALF', {}, 3_000),
      at(8, 'END_SECOND_HALF', {}, 5_700),
      at(9, 'COMPLETE_MATCH'),
    ]);
    const match = {
      matchId: 'm1',
      homeTeamId: 'team-home',
      awayTeamId: 'team-away',
      state: completed,
    };
    expect(calculateStandings([match])[0]).toMatchObject({
      teamId: 'team-home',
      points: 3,
      goalDifference: 1,
    });
    const stats = calculatePlayerStatistics([match]);
    expect(stats.find((row) => row.playerId === home[0])?.goals).toBe(1);
    expect(stats.find((row) => row.playerId === home[1])?.cleanSheets).toBe(1);
  });

  it('calculates draw points without selecting a winner', () => {
    const completed = rebuild([
      ...base(),
      at(5, 'END_FIRST_HALF', {}, 2_710),
      at(6, 'START_SECOND_HALF', {}, 3_000),
      at(7, 'END_SECOND_HALF', {}, 5_700),
      at(8, 'COMPLETE_MATCH'),
    ]);
    const standings = calculateStandings([
      { matchId: 'draw', homeTeamId: 'a', awayTeamId: 'b', state: completed },
    ]);
    expect(standings.map((row) => row.points)).toEqual([1, 1]);
    expect(completed.result).toMatchObject({ draw: true });
  });

  it('attributes own goals to the opponent and not the player scoring leaderboard', () => {
    const completed = rebuild([
      ...base(),
      at(5, 'RECORD_OWN_GOAL', { side: 'HOME', playerId: home[0] }),
      at(6, 'END_FIRST_HALF', {}, 2_710),
      at(7, 'START_SECOND_HALF', {}, 3_000),
      at(8, 'END_SECOND_HALF', {}, 5_700),
      at(9, 'COMPLETE_MATCH'),
    ]);
    expect(completed.score).toEqual({ HOME: 0, AWAY: 1 });
    expect(
      calculatePlayerStatistics([
        { matchId: 'own-goal', homeTeamId: 'a', awayTeamId: 'b', state: completed },
      ]).find((row) => row.playerId === home[0])?.goals ?? 0,
    ).toBe(0);
  });

  it('supports small-sided lineups with a goalkeeper and captain', () => {
    const state = rebuild(
      [
        at(1, 'CONFIRM_LINEUP', {
          side: 'HOME',
          starters: home.slice(0, 7),
          substitutes: home.slice(7, 9),
          goalkeeperId: home[0],
          captainId: home[3],
        }),
        at(2, 'CONFIRM_LINEUP', { side: 'AWAY', starters: away.slice(0, 7), substitutes: [] }),
      ],
      { playersPerSide: 7 },
    );
    expect(state.lineups.HOME?.goalkeeperId).toBe(home[0]);
    expect(state.lineups.HOME?.captainId).toBe(home[3]);
    expect(() =>
      rebuild([at(1, 'CONFIRM_LINEUP', { side: 'HOME', starters: home.slice(0, 11) })], {
        playersPerSide: 7,
      }),
    ).toThrow('exactly 7');
    expect(() =>
      rebuild([
        at(1, 'CONFIRM_LINEUP', {
          side: 'HOME',
          starters: home.slice(0, 11),
          goalkeeperId: home[11],
        }),
      ]),
    ).toThrow('goalkeeperId must be a starter');
  });

  it('counts team match statistics, including goals as shots on target', () => {
    const state = rebuild([
      ...base(),
      at(5, 'RECORD_SHOT', { side: 'HOME', playerId: home[9], outcome: 'ON_TARGET' }),
      at(6, 'RECORD_SHOT', { side: 'HOME', outcome: 'OFF_TARGET' }),
      at(7, 'RECORD_GOAL', { side: 'HOME', playerId: home[9] }),
      at(8, 'RECORD_CORNER', { side: 'AWAY' }),
      at(9, 'RECORD_FOUL', { side: 'AWAY', playerId: away[4] }),
      at(10, 'RECORD_OFFSIDE', { side: 'HOME' }),
      at(11, 'GIVE_YELLOW_CARD', { side: 'AWAY', playerId: away[4] }),
      at(12, 'RECORD_OWN_GOAL', { side: 'AWAY', playerId: away[2] }),
    ]);
    expect(state.stats.HOME).toMatchObject({
      shots: 3,
      shotsOnTarget: 2,
      offsides: 1,
      corners: 0,
    });
    expect(state.stats.AWAY).toMatchObject({ corners: 1, fouls: 1, saves: 1, yellowCards: 1 });
    expect(state.score).toEqual({ HOME: 2, AWAY: 0 });
    expect(() =>
      rebuild([...base(), at(5, 'RECORD_SHOT', { side: 'HOME', outcome: 'X' })]),
    ).toThrow();
  });
});
