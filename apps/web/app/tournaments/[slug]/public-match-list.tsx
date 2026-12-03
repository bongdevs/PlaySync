import { Badge } from '@playsync/ui';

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
    team: { name: string; shortName: string | null } | null;
  }>;
};

const liveStatuses = new Set(['LIVE', 'PAUSED']);
const finishedStatuses = new Set(['COMPLETED', 'FINAL']);

function statusLabel(status: string) {
  if (liveStatuses.has(status)) return 'Live';
  if (finishedStatuses.has(status)) return 'Result';
  return status.charAt(0) + status.slice(1).toLowerCase().replaceAll('_', ' ');
}

/** Live matches first, then upcoming in schedule order, then results, newest first. */
export function orderForOverview(fixtures: PublicFixture[]): PublicFixture[] {
  const time = (fixture: PublicFixture) =>
    fixture.scheduledAt ? new Date(fixture.scheduledAt).getTime() : Number.MAX_SAFE_INTEGER;
  const rank = (fixture: PublicFixture) =>
    liveStatuses.has(fixture.status) ? 0 : finishedStatuses.has(fixture.status) ? 2 : 1;
  return [...fixtures].sort((left, right) => {
    const byRank = rank(left) - rank(right);
    if (byRank) return byRank;
    return rank(left) === 2 ? time(right) - time(left) : time(left) - time(right);
  });
}

export function PublicMatchList({ fixtures, slug }: { fixtures: PublicFixture[]; slug: string }) {
  return (
    <ul className="public-match-list">
      {fixtures.map((fixture) => {
        const live = liveStatuses.has(fixture.status);
        const finished = finishedStatuses.has(fixture.status);
        const teams = fixture.participants
          .map(
            (participant) =>
              participant.team?.shortName ||
              participant.team?.name ||
              participant.slotLabel ||
              'TBD',
          )
          .join(' vs ');
        return (
          <li key={fixture.id} className="public-match-row">
            <div>
              <strong>
                {fixture.code} · {fixture.roundLabel || fixture.name || 'Match'}
              </strong>
              <span>{teams}</span>
              <small>
                {fixture.scheduledAt
                  ? new Date(fixture.scheduledAt).toLocaleString()
                  : 'Time to be announced'}
                {fixture.venue ? ` · ${fixture.venue.name}` : ''}
              </small>
            </div>
            <Badge tone={live ? 'success' : finished ? 'neutral' : 'brand'}>
              {statusLabel(fixture.status)}
            </Badge>
            {live || finished ? (
              <a
                className={`ps-button ps-button--sm ${live ? 'ps-button--primary' : 'ps-button--outline'}`}
                href={`/tournaments/${encodeURIComponent(slug)}/matches/${fixture.id}/live`}
              >
                {live ? 'Watch live' : 'View scorecard'}
              </a>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
