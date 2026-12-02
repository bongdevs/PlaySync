import { describe, expect, it } from 'vitest';
import { footballSettingsSchema } from './football.schemas.js';

describe('football settings input', () => {
  it('accepts independent football configuration', () => {
    expect(
      footballSettingsSchema.parse({
        regulationMinutes: 90,
        halfMinutes: 45,
        substitutionLimit: 5,
        rankingRules: ['POINTS', 'GOAL_DIFFERENCE'],
      }),
    ).toMatchObject({ regulationMinutes: 90, halfMinutes: 45 });
  });

  it('rejects unknown or inconsistent settings', () => {
    expect(() =>
      footballSettingsSchema.parse({ regulationMinutes: 80, halfMinutes: 45 }),
    ).toThrow();
    expect(() => footballSettingsSchema.parse({ cricketOvers: 20 })).toThrow();
  });
});
