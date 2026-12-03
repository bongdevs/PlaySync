import { describe, expect, it } from 'vitest';
import {
  calculatePlayerStatistics,
  calculateStandings,
  createInitialState,
  defaultStandingsConfig,
  deriveMatchOutcome,
  executeCommand,
  project,
  rebuild,
  reverse,
  type CricketCommand,
  type CricketEvent,
} from './index.js';

function run(
  state: ReturnType<typeof createInitialState>,
  type: CricketCommand['type'],
  payload: Record<string, unknown> = {},
) {
  const result = executeCommand(state, {
    commandId: `${state.version}-${type}`,
    expectedVersion: state.version,
    type,
    payload,
  });
  return result.state;
}
function delivery(state: ReturnType<typeof createInitialState>, payload: Record<string, unknown>) {
  return run(state, 'RECORD_DELIVERY', payload);
}
function setup() {
  let state = createInitialState({ overs: 2 });
  state = run(state, 'START_MATCH');
  state = run(state, 'START_INNINGS', { batting: 'A' });
  state = run(state, 'SELECT_OPENING_BATTERS', { striker: 'b1', nonStriker: 'b2' });
  state = run(state, 'SELECT_BOWLER', { bowler: 'w1' });
  return state;
}

describe('cricket event sourced engine', () => {
  it('records legal runs, boundaries and strike changes', () => {
    let state = setup();
    state = delivery(state, { runs: 4 });
    state = delivery(state, { runs: 1 });
    const view = project(state);
    expect(view.score).toBe(5);
    expect(view.overs).toBe('0.2');
    expect(view.batters.b1?.fours).toBe(1);
    expect(view.striker).toBe('b2');
  });
  it('handles wides, multiple wides, no-ball runs, byes and leg byes', () => {
    let state = setup();
    state = delivery(state, { wides: 2 });
    state = delivery(state, { wides: 1 });
    state = delivery(state, { noBall: true, runs: 4 });
    state = delivery(state, { byes: 2 });
    state = delivery(state, { legByes: 1 });
    expect(project(state).score).toBe(11);
    expect(project(state).extras).toMatchObject({ wides: 3, noBalls: 1, byes: 2, legByes: 1 });
    expect(project(state).overs).toBe('0.2');
  });
  it('records bowled and caught wickets and fall of wickets', () => {
    let state = setup();
    state = delivery(state, { runs: 1, wicket: 'BOWLED' });
    state = run(state, 'RESUME_BATTER', { batter: 'b3' });
    state = delivery(state, { wicket: 'CAUGHT' });
    expect(project(state).wickets).toBe(2);
    expect(project(state).fallOfWickets).toHaveLength(2);
    expect(project(state).bowlers.w1?.wickets).toBe(2);
  });
  it('keeps a partnership across overs and extras until a wicket falls', () => {
    let state = setup();
    for (let n = 0; n < 6; n += 1) state = delivery(state, { runs: 2 });
    state = delivery(state, { wides: 1 });
    state = delivery(state, { runs: 1 });
    expect(project(state).partnership).toMatchObject({ runs: 14, balls: 7 });

    state = delivery(state, { wicket: 'BOWLED' });
    expect(project(state).partnership).toBeUndefined();
    state = run(state, 'RESUME_BATTER', { batter: 'b3' });
    state = delivery(state, { runs: 4 });
    expect(project(state).partnership).toMatchObject({ runs: 4, balls: 1 });
  });
  it('shows the completed over until the next over starts', () => {
    let state = setup();
    for (let n = 0; n < 6; n += 1) state = delivery(state, { runs: n === 5 ? 4 : 0 });
    expect(project(state).lastOver).toEqual(['0', '0', '0', '0', '0', '4']);
    state = run(state, 'CHANGE_BOWLER', { bowler: 'w2' });
    state = delivery(state, { runs: 2 });
    expect(project(state).lastOver).toEqual(['2']);
  });
  it('changes strike on odd byes, leg byes and runs taken off a wide', () => {
    let state = setup();
    state = delivery(state, { byes: 1 });
    expect(project(state).striker).toBe('b2');
    state = delivery(state, { legByes: 3 });
    expect(project(state).striker).toBe('b1');
    state = delivery(state, { wides: 2 });
    expect(project(state).striker).toBe('b2');
    state = delivery(state, { wides: 1 });
    expect(project(state).striker).toBe('b2');
    expect(project(state).lastOver).toEqual(['1B', '3LB', '2WD', '1WD']);
  });
  it('records, changes and clears the player of the match', () => {
    let state = setup();
    state = run(state, 'SET_PLAYER_OF_MATCH', { player: 'b1' });
    expect(project(state).playerOfMatch).toBe('b1');
    state = run(state, 'SET_PLAYER_OF_MATCH', { player: 'w1' });
    expect(project(state).playerOfMatch).toBe('w1');
    state = run(state, 'SET_PLAYER_OF_MATCH', { player: null });
    expect(project(state).playerOfMatch).toBeUndefined();
  });
  it('swaps strike on request', () => {
    let state = setup();
    state = run(state, 'SWAP_STRIKE');
    expect(project(state)).toMatchObject({ striker: 'b2', nonStriker: 'b1' });
  });
  it('runs out the non-striker and keeps the striker on strike', () => {
    let state = setup();
    state = delivery(state, { runs: 0, wicket: 'RUN_OUT', outBatter: 'b2', fielder: 'f1' });
    const view = project(state);
    expect(view.batters.b2?.out).toBe(true);
    expect(view.batters.b1?.out).toBe(false);
    expect(view.striker).toBe('b1');
    expect(view.nonStriker).toBeUndefined();
    expect(view.bowlers.w1?.wickets).toBe(0);
    state = run(state, 'RESUME_BATTER', { batter: 'b3' });
    expect(project(state)).toMatchObject({ striker: 'b1', nonStriker: 'b3' });
  });
  it('puts the incoming batter on strike after a catch even if the batters crossed', () => {
    let state = setup();
    state = delivery(state, { runs: 1, wicket: 'CAUGHT' });
    expect(project(state)).toMatchObject({ striker: undefined, nonStriker: 'b2' });
    state = run(state, 'RESUME_BATTER', { batter: 'b3' });
    expect(project(state)).toMatchObject({ striker: 'b3', nonStriker: 'b2' });
  });
  it('ends an innings at maximum legal balls and exposes run rate', () => {
    let state = setup();
    for (let n = 0; n < 12; n += 1) state = delivery(state, { runs: 1 });
    expect(project(state).overs).toBe('2.0');
    expect(project(state).score).toBe(12);
    expect(project(state).runRate).toBe(6);
  });
  it('is idempotent and rejects stale versions', () => {
    const state = setup();
    const command = {
      commandId: 'same',
      expectedVersion: state.version,
      type: 'RECORD_DELIVERY' as const,
      payload: { runs: 2 },
    };
    const first = executeCommand(state, command);
    const second = executeCommand(first.state, {
      ...command,
      expectedVersion: first.state.version,
    });
    expect(second.event).toBeUndefined();
    expect(() =>
      executeCommand(state, { ...command, commandId: 'stale', expectedVersion: 99 }),
    ).toThrow('MATCH_VERSION_CONFLICT');
  });
  it('rebuilds deterministically from serializable events', () => {
    let state = createInitialState({ overs: 2 });
    const events: CricketEvent[] = [];
    for (const [type, payload] of [
      ['START_MATCH', {}],
      ['START_INNINGS', { batting: 'A' }],
      ['SELECT_OPENING_BATTERS', { striker: 'b1', nonStriker: 'b2' }],
      ['SELECT_BOWLER', { bowler: 'w1' }],
      ['RECORD_DELIVERY', { runs: 6 }],
    ] as const) {
      const result = executeCommand(state, {
        commandId: `${type}`,
        expectedVersion: state.version,
        type,
        payload,
      });
      if (result.event) events.push(result.event);
      state = result.state;
    }
    expect(project(rebuild(events, { overs: 2 })).score).toBe(6);
    expect(state.version).toBe(5);
  });
  it('rebuilds an audit-safe reversal without deleting the original event', () => {
    const state = setup();
    const deliveryResult = executeCommand(state, {
      commandId: 'six-to-reverse',
      expectedVersion: state.version,
      type: 'RECORD_DELIVERY',
      payload: { runs: 6 },
    });
    const baseEvents = [
      ...Array.from({ length: 4 }, (_value, index) => ({
        sequence: index + 1,
        id: `setup-${index + 1}`,
        commandId: `setup-${index + 1}`,
        type: ['START_MATCH', 'START_INNINGS', 'SELECT_OPENING_BATTERS', 'SELECT_BOWLER'][
          index
        ] as CricketEvent['type'],
        version: 1,
        payload:
          index === 1
            ? { batting: 'A' }
            : index === 2
              ? { striker: 'b1', nonStriker: 'b2' }
              : index === 3
                ? { bowler: 'w1' }
                : {},
        occurredAt: new Date(0).toISOString(),
      })),
      deliveryResult.event!,
    ];
    const events = reverse(baseEvents, 'six-to-reverse', { overs: 2 });
    const rebuilt = rebuild(events, { overs: 2 });
    expect(events).toHaveLength(6);
    expect(project(rebuilt).score).toBe(0);
    expect(rebuilt.version).toBe(6);
  });
  it('supports target reaching on a no-ball and ties', () => {
    let state = setup();
    state = delivery(state, { noBall: true, runs: 2 });
    expect(project(state).score).toBe(3);
    state = run(state, 'END_INNINGS');
    state = run(state, 'START_INNINGS', { batting: 'B' });
    state = run(state, 'SELECT_OPENING_BATTERS', { striker: 'x', nonStriker: 'y' });
    state = run(state, 'SELECT_BOWLER', { bowler: 'z' });
    expect(project(state).target).toBe(4);
  });
});

const statisticEvent = (
  sequence: number,
  type: CricketEvent['type'],
  payload: Record<string, unknown> = {},
): CricketEvent => ({
  sequence,
  id: `event-${sequence}`,
  commandId: `00000000-0000-4000-8000-${String(sequence).padStart(12, '0')}`,
  type,
  version: 1,
  payload,
  occurredAt: '2026-07-29T00:00:00.000Z',
});

const completedMatch = (
  id: string,
  firstRuns: number,
  secondRuns: number,
  options: { caught?: boolean; secondEnded?: boolean } = {},
) => ({
  id,
  homeTeamId: 'team-a',
  awayTeamId: 'team-b',
  status: 'COMPLETED',
  settings: { overs: 1 },
  events: [
    statisticEvent(1, 'START_MATCH'),
    statisticEvent(2, 'START_INNINGS', { batting: 'A' }),
    statisticEvent(3, 'SELECT_OPENING_BATTERS', { striker: 'a1', nonStriker: 'a2' }),
    statisticEvent(4, 'SELECT_BOWLER', { bowler: 'b1' }),
    statisticEvent(5, 'RECORD_DELIVERY', { runs: firstRuns }),
    statisticEvent(6, 'END_INNINGS'),
    statisticEvent(7, 'START_INNINGS', { batting: 'B' }),
    statisticEvent(8, 'SELECT_OPENING_BATTERS', { striker: 'b2', nonStriker: 'b3' }),
    statisticEvent(9, 'SELECT_BOWLER', { bowler: 'a3' }),
    statisticEvent(10, 'RECORD_DELIVERY', {
      runs: secondRuns,
      ...(options.caught ? { wicket: 'CAUGHT', fielderId: 'a4' } : {}),
    }),
    ...(options.secondEnded === false ? [] : [statisticEvent(11, 'END_INNINGS')]),
    statisticEvent(options.secondEnded === false ? 11 : 12, 'COMPLETE_MATCH'),
  ],
});

describe('tournament cricket projections', () => {
  it('does not count an incomplete innings as a result', () => {
    const source = completedMatch('incomplete', 5, 3, { secondEnded: false });
    expect(deriveMatchOutcome(source)).toMatchObject({
      kind: 'INCOMPLETE',
      reason: 'An innings is still incomplete.',
    });
    expect(calculateStandings(['team-a', 'team-b'], [source])[0]?.played).toBe(0);
  });

  it('awards no-result points without adding NRR for an abandoned match', () => {
    const source = {
      id: 'abandoned',
      homeTeamId: 'team-a',
      awayTeamId: 'team-b',
      status: 'ABANDONED',
      settings: { overs: 1 },
      events: [statisticEvent(1, 'ABANDON_MATCH')],
    };
    const rows = calculateStandings(['team-a', 'team-b'], [source]);
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ played: 1, noResults: 1, points: 1, nrr: 0 }),
      ]),
    );
  });

  it('records a tie and derives fielding statistics', () => {
    const source = completedMatch('tie', 4, 4, { caught: true });
    const rows = calculateStandings(['team-a', 'team-b'], [source]);
    expect(rows.every((row) => row.tied === 1 && row.points === 1)).toBe(true);
    expect(rows.find((row) => row.teamId === 'team-a')?.runsFor).toBe(4);
    expect(calculatePlayerStatistics([source]).find((row) => row.playerId === 'a4')?.catches).toBe(
      1,
    );
  });

  it('uses configured walkover points and excludes walkovers from NRR', () => {
    const source = {
      id: 'walkover',
      homeTeamId: 'team-a',
      awayTeamId: 'team-b',
      status: 'COMPLETED',
      walkoverTeamId: 'team-b',
      settings: { overs: 20 },
      events: [],
    };
    const rows = calculateStandings(['team-a', 'team-b'], [source], {
      ...defaultStandingsConfig,
      walkoverWinPoints: 3,
      walkoverLossPoints: -1,
    });
    expect(rows[0]).toMatchObject({ teamId: 'team-b', won: 1, points: 3, nrr: 0 });
    expect(rows[1]).toMatchObject({ teamId: 'team-a', lost: 1, points: -1, nrr: 0 });
  });
});
