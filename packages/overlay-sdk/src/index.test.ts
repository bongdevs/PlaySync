import { describe, expect, it } from 'vitest';
import {
  AnimationDeduplicator,
  defaultOverlayConfig,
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
});
