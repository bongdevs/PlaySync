export type FixtureFormat =
  | 'SINGLE_MATCH'
  | 'CUSTOM_SERIES'
  | 'SINGLE_ROUND_ROBIN'
  | 'DOUBLE_ROUND_ROBIN'
  | 'SINGLE_ELIMINATION'
  | 'GROUPS_KNOCKOUT'
  | 'CUSTOM';

export type Fixture = Readonly<{
  code: string;
  roundLabel: string;
  homeTeamId?: string;
  awayTeamId?: string;
  scheduledAt?: string;
  venueId?: string;
  dependencies?: string[];
  bye?: boolean;
}>;

export type Conflict = Readonly<{
  code: string;
  type: 'TEAM_OVERLAP' | 'VENUE_OVERLAP' | 'MINIMUM_REST';
  fixtureCodes: string[];
  message: string;
}>;

export type FixtureOptions = Readonly<{
  startAt?: string;
  intervalMinutes?: number;
  minimumRestMinutes?: number;
  venueIds?: string[];
}>;

function slot(
  code: string,
  roundLabel: string,
  homeTeamId?: string,
  awayTeamId?: string,
  scheduledAt?: string,
  venueId?: string,
  dependencies?: string[],
): Fixture {
  return {
    code,
    roundLabel,
    ...(homeTeamId ? { homeTeamId } : {}),
    ...(awayTeamId ? { awayTeamId } : {}),
    ...(scheduledAt ? { scheduledAt } : {}),
    ...(venueId ? { venueId } : {}),
    ...(dependencies?.length ? { dependencies } : {}),
  };
}

function schedule(index: number, options: FixtureOptions) {
  if (!options.startAt) return undefined;
  const date = new Date(options.startAt);
  date.setMinutes(date.getMinutes() + index * (options.intervalMinutes ?? 120));
  return date.toISOString();
}

export function singleMatch(teams: string[], options: FixtureOptions = {}): Fixture[] {
  if (teams.length !== 2 || teams[0] === teams[1])
    throw new Error('A single match requires two different teams.');
  return [slot('M001', 'Match 1', teams[0], teams[1], schedule(0, options), options.venueIds?.[0])];
}

export function roundRobin(
  teams: string[],
  double = false,
  options: FixtureOptions = {},
): Fixture[] {
  if (new Set(teams).size !== teams.length || teams.length < 2)
    throw new Error('Round robin requires unique teams.');
  const list = [...teams];
  if (list.length % 2) list.push('__BYE__');
  const rounds = list.length - 1;
  const half = list.length / 2;
  const fixtures: Fixture[] = [];
  for (let round = 0; round < rounds; round += 1) {
    for (let i = 0; i < half; i += 1) {
      const home = list[i];
      const away = list[list.length - 1 - i];
      if (home === '__BYE__' || away === '__BYE__') continue;
      const index = fixtures.length;
      fixtures.push(
        slot(
          `M${String(index + 1).padStart(3, '0')}`,
          `Round ${round + 1}`,
          home,
          away,
          schedule(index, options),
          options.venueIds?.[index % (options.venueIds?.length || 1)],
        ),
      );
    }
    const last = list.pop();
    if (last) list.splice(1, 0, last);
  }
  if (double) {
    const first = fixtures.length;
    fixtures.push(
      ...fixtures.map((fixture, index) =>
        slot(
          `M${String(first + index + 1).padStart(3, '0')}`,
          `${fixture.roundLabel} (return)`,
          fixture.awayTeamId,
          fixture.homeTeamId,
          schedule(first + index, options),
          options.venueIds?.[(first + index) % (options.venueIds?.length || 1)],
        ),
      ),
    );
  }
  return fixtures;
}

export function doubleRoundRobin(teams: string[], options: FixtureOptions = {}): Fixture[] {
  return roundRobin(teams, true, options);
}

export function knockout(teams: string[], options: FixtureOptions = {}): Fixture[] {
  if (new Set(teams).size !== teams.length || teams.length < 2)
    throw new Error('Knockout requires unique teams.');
  const size = 2 ** Math.ceil(Math.log2(teams.length));
  const padded: string[] = [...teams, ...Array<string>(size - teams.length).fill('__BYE__')];
  const fixtures: Fixture[] = [];
  let roundTeams = padded;
  let round = 1;
  while (roundTeams.length > 1) {
    const next: string[] = [];
    for (let i = 0; i < roundTeams.length; i += 2) {
      const home = roundTeams[i];
      const away = roundTeams[i + 1];
      if (!home || !away) throw new Error('Knockout bracket is incomplete.');
      const label =
        roundTeams.length === 2
          ? 'Final'
          : roundTeams.length === 4
            ? 'Semi-final'
            : `Round ${round}`;
      if (home === '__BYE__' && away === '__BYE__') {
        next.push('__BYE__');
        continue;
      }
      if (home === '__BYE__' || away === '__BYE__') {
        next.push(home === '__BYE__' ? away : home);
        continue;
      }
      const index = fixtures.length;
      const code = `M${String(index + 1).padStart(3, '0')}`;
      const homeIsDependency = home.startsWith('WINNER:') || home.startsWith('LOSER:');
      const awayIsDependency = away.startsWith('WINNER:') || away.startsWith('LOSER:');
      fixtures.push(
        homeIsDependency || awayIsDependency
          ? {
              ...slot(
                code,
                label,
                undefined,
                undefined,
                schedule(index, options),
                options.venueIds?.[index % (options.venueIds?.length || 1)],
              ),
              dependencies: [home, away],
            }
          : slot(
              code,
              label,
              home,
              away,
              schedule(index, options),
              options.venueIds?.[index % (options.venueIds?.length || 1)],
            ),
      );
      next.push(`WINNER:${code}`);
    }
    roundTeams = next;
    round += 1;
  }
  return fixtures.map((fixture, index) => {
    const scheduledAt = fixture.scheduledAt ?? schedule(index, options);
    const dependencies =
      fixture.roundLabel === 'Final' || fixture.roundLabel === 'Semi-final' ? [] : undefined;
    return scheduledAt
      ? { ...fixture, scheduledAt, ...(dependencies ? { dependencies } : {}) }
      : fixture;
  });
}

export function groupQualification(
  groups: Readonly<Record<string, string[]>>,
  qualifiersPerGroup: number,
  knockoutSize = qualifiersPerGroup * Object.keys(groups).length,
): string[] {
  if (qualifiersPerGroup < 1) throw new Error('At least one qualifier is required.');
  const qualified = Object.keys(groups)
    .sort()
    .flatMap((group) =>
      (groups[group] ?? []).slice(0, qualifiersPerGroup).map((team) => `${group}:${team}`),
    );
  return qualified.slice(0, knockoutSize);
}

export function detectConflicts(fixtures: readonly Fixture[], minimumRestMinutes = 0): Conflict[] {
  const conflicts: Conflict[] = [];
  const ordered = fixtures
    .filter(
      (fixture): fixture is Fixture & { scheduledAt: string } =>
        typeof fixture.scheduledAt === 'string',
    )
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  for (let i = 0; i < ordered.length; i += 1)
    for (let j = i + 1; j < ordered.length; j += 1) {
      const a = ordered[i];
      const b = ordered[j];
      if (!a || !b) continue;
      const aTime = new Date(a.scheduledAt).getTime();
      const bTime = new Date(b.scheduledAt).getTime();
      if (a.venueId && a.venueId === b.venueId && Math.abs(aTime - bTime) < 120 * 60_000)
        conflicts.push({
          code: 'VENUE_OVERLAP',
          type: 'VENUE_OVERLAP',
          fixtureCodes: [a.code, b.code],
          message: `Venue ${a.venueId} is double-booked.`,
        });
      const teamsA = [a.homeTeamId, a.awayTeamId].filter(Boolean);
      const teamsB = [b.homeTeamId, b.awayTeamId].filter(Boolean);
      if (teamsA.some((team) => teamsB.includes(team))) {
        const gap = Math.abs(aTime - bTime) / 60_000;
        if (gap < 120)
          conflicts.push({
            code: 'TEAM_OVERLAP',
            type: 'TEAM_OVERLAP',
            fixtureCodes: [a.code, b.code],
            message: 'A team is scheduled in overlapping matches.',
          });
        else if (minimumRestMinutes > 0 && gap < minimumRestMinutes)
          conflicts.push({
            code: 'MINIMUM_REST',
            type: 'MINIMUM_REST',
            fixtureCodes: [a.code, b.code],
            message: `A team has only ${Math.round(gap)} minutes rest.`,
          });
      }
    }
  return conflicts;
}

export function preserveManualFixtures(
  generated: readonly Fixture[],
  existing: readonly Fixture[],
): Fixture[] {
  const manual = new Map(existing.map((fixture) => [fixture.code, fixture]));
  return generated.map((fixture) => manual.get(fixture.code) ?? fixture);
}
