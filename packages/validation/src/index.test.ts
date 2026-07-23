import { describe, expect, it } from 'vitest';

import { healthResponseSchema } from './index.js';

describe('health response schema', () => {
  it('accepts a healthy API response', () => {
    expect(
      healthResponseSchema.safeParse({
        service: 'playsync-api',
        status: 'ok',
        timestamp: new Date().toISOString(),
        dependencies: {
          database: { status: 'up', latencyMs: 2 },
          valkey: { status: 'up', latencyMs: 1 },
        },
      }).success,
    ).toBe(true);
  });
});
