export type PublicScoreline = {
  home: string | null;
  away: string | null;
  homeDetail: string | null;
  awayDetail: string | null;
  winner: 'HOME' | 'AWAY' | null;
  batting: 'HOME' | 'AWAY' | null;
  note: string | null;
  playerOfMatch: string | null;
};

export type PublicFixture = {
  id: string;
  code: string;
  name: string | null;
  roundLabel: string | null;
  scheduledAt: string | null;
  status: string;
  venue: { name: string; city: string | null } | null;
  participants: Array<{
    side: string;
    slotLabel: string | null;
    team: {
      id?: string;
      name: string;
      shortName: string | null;
      primaryColor?: string | null;
    } | null;
  }>;
  scoreline?: PublicScoreline | null;
};

export const liveStatuses = new Set(['LIVE', 'PAUSED']);
export const finishedStatuses = new Set(['COMPLETED', 'FINAL']);
const offStatuses = new Set(['POSTPONED', 'ABANDONED', 'CANCELLED']);

export function isLive(fixture: PublicFixture) {
  return liveStatuses.has(fixture.status);
}
export function isFinished(fixture: PublicFixture) {
  return finishedStatuses.has(fixture.status);
}
export function isUpcoming(fixture: PublicFixture) {
  return !isLive(fixture) && !isFinished(fixture) && !offStatuses.has(fixture.status);
}

/** Live matches first, then upcoming in schedule order, then results, newest first. */
export function orderForOverview(fixtures: PublicFixture[]): PublicFixture[] {
  const time = (fixture: PublicFixture) =>
    fixture.scheduledAt ? new Date(fixture.scheduledAt).getTime() : Number.MAX_SAFE_INTEGER;
  const rank = (fixture: PublicFixture) => (isLive(fixture) ? 0 : isFinished(fixture) ? 2 : 1);
  return [...fixtures].sort((left, right) => {
    const byRank = rank(left) - rank(right);
    if (byRank) return byRank;
    return rank(left) === 2 ? time(right) - time(left) : time(left) - time(right);
  });
}

export function matchTime(value: string | null, timezone?: string) {
  if (!value) return 'Time TBA';
  return new Intl.DateTimeFormat('en', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    ...(timezone ? { timeZone: timezone } : {}),
  }).format(new Date(value));
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 3)
    .toUpperCase();
}

/** Team crest: the team's colour when set, otherwise a stable colour from its name. */
export function TeamBadge({
  name,
  color,
  size = 'md',
}: {
  name: string;
  color?: string | null | undefined;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
}) {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) % 360;
  // The team form pre-fills #0a8484, so treat it as "no colour chosen" to keep teams apart.
  const chosen = color && color.toLowerCase() !== '#0a8484' ? color : null;
  const background = chosen || `hsl(${hash} 55% 38%)`;
  return (
    <span className={`pm-badge pm-badge--${size}`} style={{ background }} aria-hidden="true">
      {initials(name)}
    </span>
  );
}

function statusPill(fixture: PublicFixture) {
  if (isLive(fixture))
    return (
      <span className="pm-pill pm-pill--live">
        {fixture.status === 'PAUSED' ? 'Paused' : 'Live'}
      </span>
    );
  if (isFinished(fixture)) return <span className="pm-pill">Result</span>;
  if (offStatuses.has(fixture.status))
    return (
      <span className="pm-pill pm-pill--warn">
        {fixture.status.charAt(0) + fixture.status.slice(1).toLowerCase()}
      </span>
    );
  return <span className="pm-pill pm-pill--soon">Upcoming</span>;
}

export function MatchCard({
  fixture,
  slug,
  timezone,
}: {
  fixture: PublicFixture;
  slug: string;
  timezone?: string | undefined;
}) {
  const live = isLive(fixture);
  const finished = isFinished(fixture);
  const line = fixture.scoreline;
  const side = (key: 'HOME' | 'AWAY') => {
    const participant = fixture.participants.find((entry) => entry.side === key);
    const name = participant?.team?.name || participant?.slotLabel || 'TBD';
    const score = key === 'HOME' ? line?.home : line?.away;
    const detail = key === 'HOME' ? line?.homeDetail : line?.awayDetail;
    const won = line?.winner === key;
    const lost = Boolean(line?.winner) && !won;
    return (
      <div className={`pm-team${won ? ' is-winner' : ''}${lost ? ' is-loser' : ''}`}>
        <TeamBadge name={name} color={participant?.team?.primaryColor} size="sm" />
        <span className="pm-team__name">
          {name}
          {live && line?.batting === key ? (
            <i className="pm-team__bat" title="Batting" aria-label="batting" />
          ) : null}
        </span>
        {score ? (
          <span className="pm-team__score">
            <strong>{score}</strong>
            {detail ? <small>{detail}</small> : null}
          </span>
        ) : null}
      </div>
    );
  };
  const body = (
    <>
      <header className="pm-card__head">
        <span>
          {fixture.code}
          {fixture.roundLabel || fixture.name ? ` · ${fixture.roundLabel || fixture.name}` : ''}
        </span>
        {statusPill(fixture)}
      </header>
      <div className="pm-card__teams">
        {side('HOME')}
        {side('AWAY')}
      </div>
      <footer className="pm-card__foot">
        {line?.note ? (
          <strong className={live ? 'is-live' : ''}>{line.note}</strong>
        ) : (
          <span>
            {matchTime(fixture.scheduledAt, timezone)}
            {fixture.venue ? ` · ${fixture.venue.name}` : ''}
          </span>
        )}
        {finished && line?.playerOfMatch ? (
          <small className="pm-card__potm">🏅 {line.playerOfMatch}</small>
        ) : live ? (
          <small className="pm-card__cta">Watch live →</small>
        ) : finished ? (
          <small className="pm-card__cta">Scorecard →</small>
        ) : null}
      </footer>
    </>
  );
  const className = `pm-card${live ? ' pm-card--live' : ''}${finished ? ' pm-card--done' : ''}`;
  return live || finished ? (
    <a
      className={className}
      href={`/tournaments/${encodeURIComponent(slug)}/matches/${fixture.id}/live`}
    >
      {body}
    </a>
  ) : (
    <article className={className}>{body}</article>
  );
}

export function PublicMatchList({
  fixtures,
  slug,
  timezone,
}: {
  fixtures: PublicFixture[];
  slug: string;
  timezone?: string | undefined;
}) {
  return (
    <div className="pm-grid">
      {fixtures.map((fixture) => (
        <MatchCard key={fixture.id} fixture={fixture} slug={slug} timezone={timezone} />
      ))}
    </div>
  );
}
