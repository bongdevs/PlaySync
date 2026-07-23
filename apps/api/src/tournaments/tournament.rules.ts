const RESERVED_SLUGS = new Set([
  'admin',
  'api',
  'auth',
  'dashboard',
  'demo',
  'edit',
  'health',
  'login',
  'new',
  'overlay',
  'public',
  'register',
  'scorer',
  'settings',
  'tournaments',
  'www',
]);

const TRANSITIONS: Record<string, readonly string[]> = {
  DRAFT: ['REGISTRATION', 'SCHEDULED', 'SUSPENDED', 'ARCHIVED'],
  REGISTRATION: ['SCHEDULED', 'ACTIVE', 'SUSPENDED', 'ARCHIVED'],
  SCHEDULED: ['REGISTRATION', 'ACTIVE', 'SUSPENDED', 'ARCHIVED'],
  ACTIVE: ['COMPLETED', 'SUSPENDED'],
  COMPLETED: ['ARCHIVED'],
  SUSPENDED: ['DRAFT', 'REGISTRATION', 'SCHEDULED', 'ACTIVE', 'ARCHIVED'],
  ARCHIVED: [],
};

export const PUBLIC_TOURNAMENT_PROJECTION = {
  id: true,
  name: true,
  slug: true,
  description: true,
  organizerName: true,
  status: true,
  visibility: true,
  locale: true,
  timezone: true,
  countryCode: true,
  city: true,
  startsAt: true,
  endsAt: true,
  registrationOpensAt: true,
  registrationClosesAt: true,
  publicContactEmail: true,
  publicContactPhone: true,
  publicWebsiteUrl: true,
  sponsorInfo: true,
  publicSettings: true,
  publishedAt: true,
  sport: { select: { code: true, name: true, nameBn: true } },
  defaultVenue: { select: { name: true, city: true } },
  logoFile: { select: { id: true } },
  coverFile: { select: { id: true } },
  rulesFile: { select: { id: true, originalName: true } },
} as const;

export function isReservedTournamentSlug(slug: string): boolean {
  return RESERVED_SLUGS.has(slug);
}

export function canTransitionTournament(current: string, target: string): boolean {
  return TRANSITIONS[current]?.includes(target) ?? false;
}
