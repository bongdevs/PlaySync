import { describe, expect, it } from 'vitest';
import {
  addValidityDays,
  featureDecision,
  matchStartDecision,
  normalizePaymentCallback,
  upgradePreview,
  type EntitlementState,
} from './index.js';

const now = new Date('2026-07-29T00:00:00.000Z');
const state = (overrides: Partial<EntitlementState> = {}): EntitlementState => ({
  status: 'ACTIVE',
  startsAt: new Date('2026-07-20T00:00:00.000Z'),
  expiresAt: new Date('2026-08-20T00:00:00.000Z'),
  maxMatches: 2,
  usedMatches: 1,
  values: { basic_overlay: true, csv_export: false, max_concurrent_live_matches: 1 },
  ...overrides,
});

describe('payment normalization', () => {
  it('normalizes provider aliases, currency, and terminal status', () => {
    expect(
      normalizePaymentCallback({
        provider: 'FAKE',
        providerReference: ' fake-payment-1 ',
        idempotencyKey: ' purchase-1 ',
        amountMinor: 12500,
        currency: 'bdt',
        status: 'paid',
      }),
    ).toEqual({
      provider: 'fake',
      providerReference: 'fake-payment-1',
      idempotencyKey: 'purchase-1',
      amountMinor: 12500,
      currency: 'BDT',
      status: 'SUCCEEDED',
    });
  });

  it('rejects unsafe amounts, unsupported providers, and unknown states', () => {
    expect(() =>
      normalizePaymentCallback({
        provider: 'unknown',
        providerReference: 'p1',
        idempotencyKey: 'i1',
        amountMinor: 1,
        currency: 'BDT',
        status: 'paid',
      }),
    ).toThrow('PAYMENT_PROVIDER_UNSUPPORTED');
    expect(() =>
      normalizePaymentCallback({
        provider: 'fake',
        providerReference: 'p1',
        idempotencyKey: 'i1',
        amountMinor: -1,
        currency: 'BDT',
        status: 'paid',
      }),
    ).toThrow('PAYMENT_AMOUNT_INVALID');
  });
});

describe('entitlement decisions', () => {
  it('consumes only a first start and permits a previously consumed match', () => {
    expect(matchStartDecision(state(), now, 0, false)).toMatchObject({
      allowed: true,
      remainingMatches: 0,
    });
    expect(matchStartDecision(state({ usedMatches: 2 }), now, 1, true).allowed).toBe(true);
  });

  it('rejects exhausted, expired, and concurrent starts', () => {
    expect(matchStartDecision(state({ usedMatches: 2 }), now, 0, false)).toMatchObject({
      allowed: false,
      code: 'MATCH_LIMIT_REACHED',
    });
    expect(
      matchStartDecision(state({ expiresAt: new Date('2026-07-28T00:00:00.000Z') }), now, 0, false),
    ).toMatchObject({ allowed: false, code: 'ENTITLEMENT_EXPIRED' });
    expect(matchStartDecision(state(), now, 1, false)).toMatchObject({
      allowed: false,
      code: 'CONCURRENT_MATCH_LIMIT_REACHED',
    });
  });

  it('enforces feature values and expiry while allowing an in-progress finish', () => {
    expect(featureDecision(state(), 'basic_overlay', now).allowed).toBe(true);
    expect(featureDecision(state(), 'csv_export', now)).toMatchObject({
      allowed: false,
      code: 'FEATURE_NOT_INCLUDED',
    });
    const expired = state({ expiresAt: new Date('2026-07-28T00:00:00.000Z') });
    expect(featureDecision(expired, 'basic_overlay', now).allowed).toBe(false);
    expect(featureDecision(expired, 'basic_overlay', now, true).allowed).toBe(true);
  });

  it('calculates validity and an upgrade without discarding usage', () => {
    expect(addValidityDays(now, 15).toISOString()).toBe('2026-08-13T00:00:00.000Z');
    expect(
      upgradePreview(
        state(),
        { maxMatches: 10, validityDays: 60, values: { csv_export: true } },
        now,
      ),
    ).toMatchObject({ usedMatchesCarriedForward: 1, remainingMatches: 9 });
  });
});
