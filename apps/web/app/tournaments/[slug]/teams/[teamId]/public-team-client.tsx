'use client';

import { EmptyState, PublicTournamentShell, Skeleton } from '@playsync/ui';
import { useEffect, useState } from 'react';
import { apiRequest } from '../../../../lib/api-client';
import {
  initials,
  isFinished,
  isLive,
  orderForOverview,
  PublicMatchList,
  TeamBadge,
  type PublicFixture,
} from '../../public-match-list';

type TeamResponse = {
  tournament: { name: string; status: string };
  standing: {
    rank: number;
    played: number;
    won: number;
    lost: number;
    tied: number;
    noResults: number;
    points: number;
    netRunRate: string | number;
    qualificationStatus: string;
    team: { name: string; shortName: string | null };
  };
  players: Array<{
    playerId: string;
    runs: number;
    wickets: number;
    catches: number;
    player: { displayName: string };
  }>;
  matches: Array<{
    id: string;
    matchId: string;
    outcome: string;
    winnerTeamId: string | null;
    isWalkover: boolean;
    match: {
      code: string;
      name: string | null;
      participants: Array<{ team: { id: string; name: string; shortName: string | null } | null }>;
    };
  }>;
};

export function PublicTeamClient({
  apiUrl,
  slug,
  teamId,
}: {
  apiUrl: string;
  slug: string;
  teamId: string;
}) {
  const [data, setData] = useState<TeamResponse>();
  const [fixtures, setFixtures] = useState<PublicFixture[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    const base = `/public/tournaments/${encodeURIComponent(slug)}`;
    apiRequest<TeamResponse>(apiUrl, `${base}/teams/${teamId}`)
      .then(setData)
      .catch((caught: unknown) =>
        setError(caught instanceof Error ? caught.message : 'Team unavailable.'),
      );
    apiRequest<PublicFixture[]>(apiUrl, `${base}/fixtures`)
      .then((items) =>
        setFixtures(
          items.filter((fixture) =>
            fixture.participants.some((participant) => participant.team?.id === teamId),
          ),
        ),
      )
      .catch(() => setFixtures([]));
  }, [apiUrl, slug, teamId]);

  const root = `/tournaments/${encodeURIComponent(slug)}`;
  const links = [
    { label: '← Tournament', href: root },
    { label: 'Matches', href: `${root}/fixtures` },
    { label: 'Standings & stats', href: `${root}/standings` },
  ];
  if (error)
    return (
      <PublicTournamentShell tournament="Team" slug={slug} links={links}>
        <div className="tournament-content">
          <EmptyState title="Team unavailable" description={error} />
        </div>
      </PublicTournamentShell>
    );
  if (!data)
    return (
      <PublicTournamentShell tournament="Team" slug={slug} links={links}>
        <div className="tournament-content">
          <Skeleton lines={9} />
        </div>
      </PublicTournamentShell>
    );

  const { standing } = data;
  const team = standing.team;
  const color = fixtures
    .flatMap((fixture) => fixture.participants)
    .find((participant) => participant.team?.id === teamId)?.team?.primaryColor;
  const ordered = orderForOverview(fixtures);
  // Form guide: the last five confirmed results.
  const form = data.matches
    .slice(-5)
    .map((result) =>
      result.outcome === 'WIN'
        ? result.winnerTeamId === teamId
          ? 'W'
          : 'L'
        : result.outcome === 'TIE'
          ? 'T'
          : 'NR',
    );
  const impact = (row: TeamResponse['players'][number]) => row.runs + row.wickets * 20;
  const squad = [...data.players].sort((left, right) => impact(right) - impact(left));
  const topRuns = [...data.players].sort((a, b) => b.runs - a.runs)[0];
  const topWickets = [...data.players].sort((a, b) => b.wickets - a.wickets)[0];
  const nrr = Number(standing.netRunRate);
  const played = ordered.filter(isFinished).length;
  const toPlay = ordered.filter((fixture) => !isFinished(fixture) && !isLive(fixture)).length;

  return (
    <PublicTournamentShell
      tournament={data.tournament.name}
      status={data.tournament.status}
      slug={slug}
      links={links}
    >
      <section className="tp-hero">
        <div className="tp-hero__inner">
          <TeamBadge name={team.name} color={color} size="xl" />
          <div className="tp-hero__text">
            <small>{data.tournament.name}</small>
            <h1>{team.name}</h1>
            <div className="tp-hero__chips">
              <span className="th-tag">#{standing.rank} in table</span>
              {standing.qualificationStatus && standing.qualificationStatus !== 'PENDING' ? (
                <span className="th-tag tp-cap">
                  {standing.qualificationStatus.replaceAll('_', ' ').toLowerCase()}
                </span>
              ) : null}
              {form.length ? (
                <span className="tp-form" aria-label={`Recent form ${form.join(' ')}`}>
                  {form.map((entry, index) => (
                    <b key={index} className={`tp-form__${entry.toLowerCase()}`}>
                      {entry}
                    </b>
                  ))}
                </span>
              ) : null}
            </div>
          </div>
          <dl className="tp-hero__stats">
            <div>
              <dt>Points</dt>
              <dd>{standing.points}</dd>
            </div>
            <div>
              <dt>W-L</dt>
              <dd>
                {standing.won}-{standing.lost}
              </dd>
            </div>
            <div>
              <dt>NRR</dt>
              <dd className={nrr >= 0 ? 'is-pos' : 'is-neg'}>
                {nrr > 0 ? '+' : ''}
                {nrr.toFixed(2)}
              </dd>
            </div>
            <div>
              <dt>Played</dt>
              <dd>{standing.played}</dd>
            </div>
          </dl>
        </div>
      </section>

      <div className="tournament-content th-content">
        <div className="th-layout">
          <div className="th-main">
            <section className="th-section">
              <header>
                <h2>Matches</h2>
                {ordered.length ? (
                  <span className="tp-count">
                    {played} played · {toPlay} to play
                  </span>
                ) : null}
              </header>
              {ordered.length ? (
                <PublicMatchList fixtures={ordered} slug={slug} />
              ) : (
                <p className="th-empty">No published matches for this team yet.</p>
              )}
            </section>
          </div>
          <aside className="th-side">
            {(topRuns && topRuns.runs > 0) || (topWickets && topWickets.wickets > 0) ? (
              <section className="th-panel">
                <header>
                  <h2>Key players</h2>
                </header>
                <div className="th-leaders">
                  {topRuns && topRuns.runs > 0 ? (
                    <a className="th-leader" href={`${root}/players/${topRuns.playerId}`}>
                      <small>Top scorer</small>
                      <strong>{topRuns.player.displayName}</strong>
                      <span>
                        <b>{topRuns.runs}</b> runs
                      </span>
                    </a>
                  ) : null}
                  {topWickets && topWickets.wickets > 0 ? (
                    <a className="th-leader" href={`${root}/players/${topWickets.playerId}`}>
                      <small>Top wicket-taker</small>
                      <strong>{topWickets.player.displayName}</strong>
                      <span>
                        <b>{topWickets.wickets}</b> wickets
                      </span>
                    </a>
                  ) : null}
                </div>
              </section>
            ) : null}
            <section className="th-panel">
              <header>
                <h2>Squad</h2>
                <span className="tp-count">{squad.length} players</span>
              </header>
              {squad.length ? (
                <ul className="tp-squad">
                  {squad.map((row) => (
                    <li key={row.playerId}>
                      <a href={`${root}/players/${row.playerId}`}>
                        <span className="tp-avatar" aria-hidden="true">
                          {initials(row.player.displayName).slice(0, 2)}
                        </span>
                        <strong>{row.player.displayName}</strong>
                        <small>
                          {row.runs} r · {row.wickets} w{row.catches ? ` · ${row.catches} ct` : ''}
                        </small>
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="th-empty">Squad not announced yet.</p>
              )}
            </section>
          </aside>
        </div>
      </div>
    </PublicTournamentShell>
  );
}
