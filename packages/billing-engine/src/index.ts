export type PaymentProviderName = 'fake';

export type NormalizedPayment = {
  provider: PaymentProviderName;
  providerReference: string;
  idempotencyKey: string;
  amountMinor: number;
  currency: string;
  status: 'SUCCEEDED' | 'FAILED' | 'REVIEW_REQUIRED';
};

export function normalizePaymentCallback(input: {
  provider: string;
  providerReference: string;
  idempotencyKey: string;
  amountMinor: number;
  currency: string;
  status: string;
}): NormalizedPayment {
  if (input.provider.toLowerCase() !== 'fake') throw new Error('PAYMENT_PROVIDER_UNSUPPORTED');
  const providerReference = input.providerReference.trim();
  const idempotencyKey = input.idempotencyKey.trim();
  if (!providerReference || providerReference.length > 180)
    throw new Error('PAYMENT_REFERENCE_INVALID');
  if (!idempotencyKey || idempotencyKey.length > 180)
    throw new Error('PAYMENT_IDEMPOTENCY_KEY_INVALID');
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor < 0)
    throw new Error('PAYMENT_AMOUNT_INVALID');
  const currency = input.currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error('PAYMENT_CURRENCY_INVALID');
  const statusMap: Record<string, NormalizedPayment['status']> = {
    succeeded: 'SUCCEEDED',
    paid: 'SUCCEEDED',
    failed: 'FAILED',
    declined: 'FAILED',
    pending: 'REVIEW_REQUIRED',
    review_required: 'REVIEW_REQUIRED',
  };
  const status = statusMap[input.status.trim().toLowerCase()];
  if (!status) throw new Error('PAYMENT_STATUS_INVALID');
  return {
    provider: 'fake',
    providerReference,
    idempotencyKey,
    amountMinor: input.amountMinor,
    currency,
    status,
  };
}

export const ENTITLEMENT_KEYS = [
  'max_matches',
  'max_teams',
  'max_members',
  'max_active_scorers',
  'max_concurrent_live_matches',
  'basic_overlay',
  'premium_overlay',
  'custom_branding',
  'remove_platform_branding',
  'sponsor_rotation',
  'csv_export',
  'custom_domain',
  'api_access',
  'validity_days',
] as const;

export type EntitlementKey = (typeof ENTITLEMENT_KEYS)[number];
export type EntitlementValues = Partial<Record<EntitlementKey, boolean | number | null>>;

export type EntitlementState = {
  status: 'ACTIVE' | 'EXPIRED' | 'SUPERSEDED' | 'REVOKED';
  startsAt: Date;
  expiresAt: Date;
  maxMatches: number | null;
  usedMatches: number;
  values: EntitlementValues;
};

export type EntitlementDecision =
  | { allowed: true; remainingMatches: number | null }
  | {
      allowed: false;
      code:
        | 'ENTITLEMENT_EXPIRED'
        | 'ENTITLEMENT_INACTIVE'
        | 'MATCH_LIMIT_REACHED'
        | 'CONCURRENT_MATCH_LIMIT_REACHED'
        | 'FEATURE_NOT_INCLUDED';
      message: string;
    };

export function addValidityDays(startsAt: Date, validityDays: number): Date {
  if (!Number.isInteger(validityDays) || validityDays < 1)
    throw new Error('Validity must be a positive whole number of days.');
  return new Date(startsAt.getTime() + validityDays * 86_400_000);
}

export function matchStartDecision(
  entitlement: EntitlementState,
  now: Date,
  concurrentLiveMatches: number,
  alreadyConsumed: boolean,
): EntitlementDecision {
  if (alreadyConsumed) return { allowed: true, remainingMatches: remainingMatches(entitlement) };
  if (entitlement.status !== 'ACTIVE')
    return {
      allowed: false,
      code: 'ENTITLEMENT_INACTIVE',
      message: 'This tournament entitlement is not active.',
    };
  if (now < entitlement.startsAt || now >= entitlement.expiresAt)
    return {
      allowed: false,
      code: 'ENTITLEMENT_EXPIRED',
      message: 'The tournament entitlement has expired.',
    };
  if (entitlement.maxMatches !== null && entitlement.usedMatches >= entitlement.maxMatches)
    return {
      allowed: false,
      code: 'MATCH_LIMIT_REACHED',
      message: 'This package has no remaining match starts.',
    };
  const maxConcurrent = numeric(entitlement.values.max_concurrent_live_matches);
  if (maxConcurrent !== null && concurrentLiveMatches >= maxConcurrent)
    return {
      allowed: false,
      code: 'CONCURRENT_MATCH_LIMIT_REACHED',
      message: 'The concurrent live match limit has been reached.',
    };
  return {
    allowed: true,
    remainingMatches:
      entitlement.maxMatches === null
        ? null
        : Math.max(0, entitlement.maxMatches - entitlement.usedMatches - 1),
  };
}

export function featureDecision(
  entitlement: EntitlementState,
  key: EntitlementKey,
  now: Date,
  allowLiveMatchToFinish = false,
): EntitlementDecision {
  if (entitlement.status !== 'ACTIVE')
    return {
      allowed: false,
      code: 'ENTITLEMENT_INACTIVE',
      message: 'This tournament entitlement is not active.',
    };
  if ((now < entitlement.startsAt || now >= entitlement.expiresAt) && !allowLiveMatchToFinish)
    return {
      allowed: false,
      code: 'ENTITLEMENT_EXPIRED',
      message: 'The tournament entitlement has expired.',
    };
  if (entitlement.values[key] !== true)
    return {
      allowed: false,
      code: 'FEATURE_NOT_INCLUDED',
      message: `${key} is not included in this package.`,
    };
  return { allowed: true, remainingMatches: remainingMatches(entitlement) };
}

export function remainingMatches(entitlement: EntitlementState): number | null {
  return entitlement.maxMatches === null
    ? null
    : Math.max(0, entitlement.maxMatches - entitlement.usedMatches);
}

export function upgradePreview(
  current: EntitlementState,
  proposed: { maxMatches: number | null; validityDays: number; values: EntitlementValues },
  now: Date,
) {
  const startsAt = now;
  const expiresAt = addValidityDays(startsAt, proposed.validityDays);
  return {
    startsAt,
    expiresAt,
    usedMatchesCarriedForward: current.usedMatches,
    maxMatches: proposed.maxMatches,
    remainingMatches:
      proposed.maxMatches === null ? null : Math.max(0, proposed.maxMatches - current.usedMatches),
    values: proposed.values,
  };
}

function numeric(value: boolean | number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
