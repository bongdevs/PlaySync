import { describe, expect, it } from 'vitest';
import { extensionSchema, updatePlanSchema, upgradeSchema } from './entitlement.schemas.js';

describe('entitlement inputs', () => {
  it('accepts editable plan limits and feature values', () => {
    expect(
      updatePlanSchema.parse({
        maxMatches: null,
        validityDays: 90,
        entitlements: {
          premium_overlay: true,
          max_concurrent_live_matches: 4,
        },
      }),
    ).toMatchObject({ maxMatches: null, validityDays: 90 });
  });

  it('rejects unknown entitlement keys and unsafe validity', () => {
    expect(() => updatePlanSchema.parse({ entitlements: { invented_feature: true } })).toThrow();
    expect(() => extensionSchema.parse({ days: 0, idempotencyKey: 'extension-1' })).toThrow();
  });

  it('requires an idempotency key for a local fake upgrade', () => {
    expect(() =>
      upgradeSchema.parse({
        planId: '10000000-0000-4000-8000-000000000002',
        idempotencyKey: 'short',
      }),
    ).toThrow();
  });
});
