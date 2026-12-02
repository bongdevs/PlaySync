import { describe, expect, it } from 'vitest';
import {
  AnimationDeduplicator,
  defaultOverlayConfig,
  mapProjectionToOverlayScore,
  overlayConfigSchema,
  overlayKinds,
} from './index.js';

describe('overlay SDK', () => {
  it('defines every supported OBS route', () => {
    expect(overlayKinds).toHaveLength(10);
    expect(overlayKinds).toContain('scorebar');
    expect(overlayKinds).toContain('event-animation');
  });

  it('bounds broadcast positioning and color configuration', () => {
    expect(defaultOverlayConfig.scale).toBe(1);
    expect(() => overlayConfigSchema.parse({ scale: 2.1 })).toThrow();
    expect(() => overlayConfigSchema.parse({ safeAreaX: 21 })).toThrow();
    expect(() => overlayConfigSchema.parse({ homeColor: 'red' })).toThrow();
  });

  it('rejects replayed and pre-snapshot animation events', () => {
    const deduplicator = new AnimationDeduplicator();
    deduplicator.recover(12);
    expect(deduplicator.accept('old', 12)).toBe(false);
    expect(deduplicator.accept('event-13', 13)).toBe(true);
    expect(deduplicator.accept('event-13', 14)).toBe(false);
    expect(deduplicator.accept('event-14', 14)).toBe(true);
  });

  it('maps cricket and football projections into a stable broadcast score shape', () => {
    const cricket = mapProjectionToOverlayScore('cricket', {
      score: 42,
      wickets: 2,
      overs: '5.3',
      batters: {},
      bowlers: {},
      lastOver: ['1', '4'],
      runRate: 7.64,
    });
    expect(cricket).toMatchObject({ sport: 'cricket', score: 42, overs: '5.3' });

    const football = mapProjectionToOverlayScore('football', {
      score: { HOME: 2, AWAY: 1 },
      phase: 'SECOND_HALF',
      clock: '67:10',
      clockSeconds: 4030,
      clockRunning: true,
      lineups: {},
      timeline: [],
      shootout: {
        HOME: { scored: 0, attempts: 0 },
        AWAY: { scored: 0, attempts: 0 },
      },
    });
    expect(football).toMatchObject({
      sport: 'football',
      score: 0,
      football: { home: 2, away: 1, phase: 'SECOND_HALF' },
    });
  });
});
