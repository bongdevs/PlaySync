import { describe, expect, it } from 'vitest';
import {
  confirmResultSchema,
  parseStandingsConfig,
  updateStandingsConfigSchema,
} from './statistics.schemas.js';

describe('cricket statistics API input', () => {
  it('accepts configurable points and deterministic ranking priority', () => {
    expect(
      updateStandingsConfigSchema.parse({
        pointsForWin: 3,
        rankingPriority: ['POINTS', 'NRR', 'WINS', 'NAME'],
      }),
    ).toEqual({
      pointsForWin: 3,
      rankingPriority: ['POINTS', 'NRR', 'WINS', 'NAME'],
    });
    expect(parseStandingsConfig({ pointsForTie: 2 }).pointsForTie).toBe(2);
  });

  it('rejects duplicate ranking keys and calculated result totals', () => {
    expect(() =>
      updateStandingsConfigSchema.parse({ rankingPriority: ['POINTS', 'POINTS'] }),
    ).toThrow();
    expect(() =>
      confirmResultSchema.parse({ playerOfMatchId: null, winnerTeamId: crypto.randomUUID() }),
    ).toThrow();
    expect(() => confirmResultSchema.parse({ runsFor: 200, runsAgainst: 199 })).toThrow();
  });
});
