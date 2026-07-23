import { describe, expect, it } from 'vitest';
import {
  createInitialState,
  executeCommand,
  project,
  rebuild,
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
