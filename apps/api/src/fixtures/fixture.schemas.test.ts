import { describe, expect, it } from 'vitest';
import { updateSchema } from './fixture.schemas.js';

describe('fixture validation', () => {
  it('requires a reason when a match is cancelled or postponed', () => {
    expect(() =>
      updateSchema.parse({
        status: 'CANCELLED',
      }),
    ).toThrow();

    expect(() =>
      updateSchema.parse({
        status: 'POSTPONED',
      }),
    ).toThrow();

    expect(() =>
      updateSchema.parse({
        status: 'CANCELLED',
        cancelledReason: 'Weather interruption',
      }),
    ).not.toThrow();
  });
});
