import { describe, expect, it } from 'vitest';
import {
  cricketCareer,
  footballCareer,
  parseProfileCode,
  randomProfileDigits,
  type CricketLine,
  type FootballLine,
} from './player-profile.stats.js';

const context = {
  matchId: 'm',
  matchCode: 'M1',
  date: '2026-12-01T10:00:00.000Z',
  tournament: { name: 'Cup', slug: 'cup' },
  team: { id: 't1', name: 'One', shortName: null, primaryColor: null },
  opponent: { id: 't2', name: 'Two', shortName: null, primaryColor: null },
  side: 'HOME' as const,
};

const cricket = (overrides: Partial<CricketLine>): CricketLine => ({
  ...context,
  result: 'W',
  batted: true,
  runs: 0,
  balls: 0,
  fours: 0,
  sixes: 0,
  out: true,
  bowled: false,
  wickets: 0,
  ballsBowled: 0,
  runsConceded: 0,
  catches: 0,
  stumpings: 0,
  runOuts: 0,
  playerOfMatch: false,
  ...overrides,
});

const football = (overrides: Partial<FootballLine>): FootballLine => ({
  ...context,
  result: 'W',
  score: { for: 1, against: 0 },
  started: true,
  goals: 0,
  assists: 0,
  yellowCards: 0,
  redCards: 0,
  cleanSheet: false,
  ...overrides,
});

describe('player profile IDs', () => {
  it('reads the ID however it is typed', () => {
    expect(parseProfileCode('CR-482193')).toEqual({ prefix: 'CR', digits: '482193' });
    expect(parseProfileCode('fb 482193')).toEqual({ prefix: 'FB', digits: '482193' });
    expect(parseProfileCode('fb482193')).toEqual({ prefix: 'FB', digits: '482193' });
    expect(parseProfileCode(' 482193 ')).toEqual({ prefix: null, digits: '482193' });
    expect(parseProfileCode('Rahim')).toBeNull();
    expect(parseProfileCode('48219')).toBeNull();
  });

  it('makes six digits that never start with zero', () => {
    expect(randomProfileDigits(() => 0)).toBe('100000');
    expect(randomProfileDigits(() => 0.999999)).toBe('999999');
  });
});

describe('career totals', () => {
  it('adds up cricket batting and bowling', () => {
    const career = cricketCareer([
      cricket({ runs: 54, balls: 40, out: true }),
      cricket({ runs: 12, balls: 10, out: false, result: 'L' }),
      cricket({ batted: false, bowled: true, wickets: 3, ballsBowled: 24, runsConceded: 20 }),
      cricket({
        runs: 101,
        balls: 60,
        out: true,
        bowled: true,
        wickets: 1,
        ballsBowled: 12,
        runsConceded: 10,
      }),
    ]);
    expect(career).toMatchObject({
      matches: 4,
      wins: 3,
      innings: 3,
      runs: 167,
      notOuts: 1,
      highestScore: '101',
      battingAverage: 83.5,
      fifties: 1,
      hundreds: 1,
      wickets: 4,
      bestBowling: '3/20',
      economy: 5,
    });
  });

  it('adds up football appearances and goals', () => {
    const career = footballCareer([
      football({ goals: 2, assists: 1 }),
      football({ result: 'D', started: false, cleanSheet: true }),
      football({ result: 'L', goals: 1, yellowCards: 1 }),
    ]);
    expect(career).toMatchObject({
      matches: 3,
      starts: 2,
      wins: 1,
      draws: 1,
      losses: 1,
      goals: 3,
      assists: 1,
      goalsPerMatch: 1,
      yellowCards: 1,
      cleanSheets: 1,
    });
  });
});
