'use client';

import { Breadcrumb, EmptyState, OrganizerDashboardShell, Skeleton } from '@playsync/ui';
import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../../../../lib/api-client';

type Settings = {
  playersPerSide: number;
  regulationMinutes: number;
  halfMinutes: number;
  extraTimeEnabled: boolean;
  extraTimeMinutes: number;
  penaltyShootoutEnabled: boolean;
  substitutionLimit: number;
  squadLimit: number;
  pointsForWin: number;
  pointsForDraw: number;
  pointsForLoss: number;
  yellowCardsForSuspension: number;
  redCardSuspensionMatches: number;
  rankingRules: string[];
};
type TeamRef = {
  id: string;
  name: string;
  shortName: string | null;
  primaryColor: string | null;
} | null;
type PlayerRef = { displayName: string } | null;
type Summary = {
  tournament: { name: string; slug: string; status: string };
  settings: Settings;
  standings: Array<{
    teamId: string;
    rank: number;
    played: number;
    won: number;
    drawn: number;
    lost: number;
    goalsFor: number;
    goalsAgainst: number;
    goalDifference: number;
    points: number;
    team: TeamRef;
  }>;
  topScorers: Array<{ playerId: string; goals: number; assists: number; player: PlayerRef }>;
  cleanSheets: Array<{ playerId: string; cleanSheets: number; player: PlayerRef }>;
  discipline?: Array<{
    playerId: string;
    yellowCards: number;
    redCards: number;
    suspensionMatches: number;
    player: PlayerRef;
  }>;
  matches: Array<{
    id: string;
    code: string;
    name: string | null;
    roundLabel: string | null;
    status: string;
    scheduledAt: string | null;
    participants: Array<{ side: string; team: TeamRef }>;
    state: { phase: string; score: Record<'HOME' | 'AWAY', number>; clock: string };
  }>;
};
type Me = { activeOrganizationId: string | null };

const formats = [
  { value: 5, label: '5-a-side', hint: 'Futsal / small pitch' },
  { value: 6, label: '6-a-side', hint: 'Small pitch' },
  { value: 7, label: '7-a-side', hint: 'Half pitch' },
  { value: 9, label: '9-a-side', hint: 'Youth / mid pitch' },
  { value: 11, label: '11-a-side', hint: 'Full football' },
];

const phaseLabel: Record<string, string> = {
  PRE_MATCH: 'Not started',
  FIRST_HALF: '1st half',
  HALF_TIME: 'Half-time',
  SECOND_HALF: '2nd half',
  FULL_TIME: 'Full-time',
  EXTRA_TIME_FIRST: 'Extra time',
  EXTRA_TIME_BREAK: 'ET break',
  EXTRA_TIME_SECOND: 'Extra time',
  SHOOTOUT: 'Penalties',
  COMPLETED: 'Final',
  ABANDONED: 'Abandoned',
};

function teamBadge(team: TeamRef, fallback: string) {
  const label = (team?.shortName || team?.name || fallback).slice(0, 3).toUpperCase();
  return (
    <span
      className="tw-team__badge"
      style={{ background: team?.primaryColor ?? '#334155' }}
      aria-hidden="true"
    >
      {label}
    </span>
  );
}

export function FootballAdminClient({
  apiUrl,
  scorerUrl,
  tournamentId,
}: {
  apiUrl: string;
  scorerUrl: string;
  tournamentId: string;
}) {
  const [organizationId, setOrganizationId] = useState('');
  const [data, setData] = useState<Summary>();
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [playersPerSide, setPlayersPerSide] = useState(11);
  const [halfMinutes, setHalfMinutes] = useState(45);

  const load = useCallback(async () => {
    try {
      const me = await apiRequest<Me>(apiUrl, '/auth/me');
      if (!me.activeOrganizationId) throw new Error('Choose an organization first.');
      setOrganizationId(me.activeOrganizationId);
      const summary = await apiRequest<Summary>(
        apiUrl,
        `/organizations/${me.activeOrganizationId}/tournaments/${tournamentId}/football`,
      );
      setData(summary);
      setPlayersPerSide(summary.settings.playersPerSide ?? 11);
      setHalfMinutes(summary.settings.halfMinutes);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Football configuration unavailable.');
    }
  }, [apiUrl, tournamentId]);
  useEffect(() => {
    void load();
  }, [load]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data) return;
    const form = new FormData(event.currentTarget);
    const number = (name: string) => Number(form.get(name));
    setSaving(true);
    setNotice(null);
    try {
      await apiRequest(
        apiUrl,
        `/organizations/${organizationId}/tournaments/${tournamentId}/football/settings`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            playersPerSide,
            halfMinutes,
            regulationMinutes: halfMinutes * 2,
            extraTimeEnabled: form.get('extraTimeEnabled') === 'on',
            extraTimeMinutes: number('extraTimeMinutes'),
            penaltyShootoutEnabled: form.get('penaltyShootoutEnabled') === 'on',
            substitutionLimit: number('substitutionLimit'),
            squadLimit: number('squadLimit'),
            pointsForWin: number('pointsForWin'),
            pointsForDraw: number('pointsForDraw'),
            pointsForLoss: number('pointsForLoss'),
            yellowCardsForSuspension: number('yellowCardsForSuspension'),
            redCardSuspensionMatches: number('redCardSuspensionMatches'),
          }),
        },
      );
      setNotice({ tone: 'success', text: 'Football rules saved.' });
      await load();
    } catch (caught) {
      setNotice({
        tone: 'error',
        text: caught instanceof Error ? caught.message : 'Rules were not saved.',
      });
    } finally {
      setSaving(false);
    }
  }

  if (error)
    return (
      <OrganizerDashboardShell title="Football">
        <EmptyState title="Football unavailable" description={error} />
      </OrganizerDashboardShell>
    );
  if (!data)
    return (
      <OrganizerDashboardShell title="Football">
        <Skeleton lines={10} />
      </OrganizerDashboardShell>
    );

  const s = data.settings;
  const sideTeam = (match: Summary['matches'][number], side: 'HOME' | 'AWAY') =>
    match.participants.find((entry) => entry.side === side)?.team ?? null;
  const scorerLink = (match: Summary['matches'][number]) => {
    const home = sideTeam(match, 'HOME')?.name ?? 'Home';
    const away = sideTeam(match, 'AWAY')?.name ?? 'Away';
    const params = new URLSearchParams({
      organizationId,
      tournamentId,
      matchId: match.id,
      sport: 'football',
      label: `${match.code}: ${home} vs ${away}`,
    });
    return `${scorerUrl}/?${params.toString()}`;
  };
  const completed = data.matches.filter((match) => match.status === 'COMPLETED').length;
  const live = data.matches.filter((match) => ['LIVE', 'PAUSED'].includes(match.status)).length;
  const totalGoals = data.matches.reduce(
    (sum, match) => sum + match.state.score.HOME + match.state.score.AWAY,
    0,
  );

  return (
    <OrganizerDashboardShell title="Football">
      <Breadcrumb
        items={[
          { label: 'Tournaments', href: '/dashboard/tournaments' },
          { label: data.tournament.name, href: `/dashboard/tournaments/${tournamentId}` },
          { label: 'Football' },
        ]}
      />
      <header className="tw-header">
        <div className="tw-header__main">
          <p className="tw-eyebrow">{data.tournament.name} · Football</p>
          <h1>Match rules &amp; tables</h1>
          <p className="tw-header__lead">
            Set the match format once. Scoring, the live page and OBS graphics all follow it.
          </p>
        </div>
        <div className="tw-header__actions">
          <Link
            className="tw-btn tw-btn--secondary"
            href={`/tournaments/${data.tournament.slug}/football`}
            target="_blank"
          >
            Public table
          </Link>
          <Link
            className="tw-btn tw-btn--quiet"
            href={`/dashboard/tournaments/${tournamentId}/overlays`}
          >
            OBS overlays
          </Link>
        </div>
      </header>

      <dl className="tw-stats">
        <div>
          <dt>Format</dt>
          <dd>
            {s.playersPerSide ?? 11}
            <small> a side</small>
          </dd>
        </div>
        <div>
          <dt>Matches played</dt>
          <dd>
            {completed}
            <small> / {data.matches.length}</small>
          </dd>
        </div>
        <div>
          <dt>Live now</dt>
          <dd className={live ? 'is-warn' : undefined}>{live}</dd>
        </div>
        <div>
          <dt>Goals</dt>
          <dd>{totalGoals}</dd>
        </div>
      </dl>

      {notice ? (
        <p
          className={`form-notice form-notice--${notice.tone}`}
          role={notice.tone === 'error' ? 'alert' : 'status'}
        >
          {notice.text}
        </p>
      ) : null}

      <section className="tw-panel">
        <div className="tw-panel__head">
          <div>
            <h2>Match format</h2>
            <p>Players on the pitch, match length and how a draw is decided.</p>
          </div>
        </div>
        <form className="fb-rules" onSubmit={(event) => void save(event)}>
          <fieldset className="fb-rules__group">
            <legend>Players per side</legend>
            <div className="fb-format">
              {formats.map((format) => (
                <button
                  key={format.value}
                  type="button"
                  aria-pressed={playersPerSide === format.value}
                  onClick={() => setPlayersPerSide(format.value)}
                >
                  <strong>{format.label}</strong>
                  <small>{format.hint}</small>
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="fb-rules__group">
            <legend>Time</legend>
            <div className="fb-rules__grid">
              <label className="fb-field">
                <span>Each half</span>
                <span className="fb-field__input">
                  <input
                    type="number"
                    min={1}
                    max={120}
                    value={halfMinutes}
                    onChange={(event) => setHalfMinutes(Number(event.target.value) || 1)}
                    required
                  />
                  <em>min</em>
                </span>
                <small>Full match: {halfMinutes * 2} min</small>
              </label>
              <label className="fb-field">
                <span>Extra time (total)</span>
                <span className="fb-field__input">
                  <input
                    name="extraTimeMinutes"
                    type="number"
                    min={2}
                    max={120}
                    defaultValue={s.extraTimeMinutes}
                    required
                  />
                  <em>min</em>
                </span>
                <small>Two equal periods</small>
              </label>
              <label className="fb-toggle">
                <input
                  name="extraTimeEnabled"
                  type="checkbox"
                  defaultChecked={s.extraTimeEnabled}
                />
                <span>
                  <strong>Extra time</strong>
                  <small>Allowed when a knockout match is level</small>
                </span>
              </label>
              <label className="fb-toggle">
                <input
                  name="penaltyShootoutEnabled"
                  type="checkbox"
                  defaultChecked={s.penaltyShootoutEnabled}
                />
                <span>
                  <strong>Penalty shootout</strong>
                  <small>Allowed after a level match</small>
                </span>
              </label>
            </div>
          </fieldset>

          <fieldset className="fb-rules__group">
            <legend>Squad</legend>
            <div className="fb-rules__grid">
              <label className="fb-field">
                <span>Substitutions per team</span>
                <span className="fb-field__input">
                  <input
                    name="substitutionLimit"
                    type="number"
                    min={0}
                    max={20}
                    defaultValue={s.substitutionLimit}
                    required
                  />
                </span>
              </label>
              <label className="fb-field">
                <span>Match-day squad size</span>
                <span className="fb-field__input">
                  <input
                    name="squadLimit"
                    type="number"
                    min={playersPerSide}
                    max={50}
                    defaultValue={Math.max(s.squadLimit, playersPerSide)}
                    required
                  />
                  <em>players</em>
                </span>
                <small>Starters + substitutes</small>
              </label>
            </div>
          </fieldset>

          <fieldset className="fb-rules__group">
            <legend>Points &amp; discipline</legend>
            <div className="fb-rules__grid fb-rules__grid--five">
              {(
                [
                  ['pointsForWin', 'Win', s.pointsForWin],
                  ['pointsForDraw', 'Draw', s.pointsForDraw],
                  ['pointsForLoss', 'Loss', s.pointsForLoss],
                  ['yellowCardsForSuspension', 'Yellows for a ban', s.yellowCardsForSuspension],
                  [
                    'redCardSuspensionMatches',
                    'Red card ban (matches)',
                    s.redCardSuspensionMatches,
                  ],
                ] as const
              ).map(([name, label, value]) => (
                <label className="fb-field" key={name}>
                  <span>{label}</span>
                  <span className="fb-field__input">
                    <input name={name} type="number" defaultValue={value} required />
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="fb-rules__actions">
            <button type="submit" className="tw-btn tw-btn--primary" disabled={saving}>
              {saving ? 'Saving…' : 'Save rules'}
            </button>
          </div>
        </form>
      </section>

      <section className="tw-panel">
        <div className="tw-panel__head">
          <div>
            <h2>Matches</h2>
            <p>Open the scorer on the phone that will record the match.</p>
          </div>
        </div>
        {data.matches.length ? (
          <table className="tw-table">
            <thead>
              <tr>
                <th scope="col">Match</th>
                <th scope="col">Score</th>
                <th scope="col">Status</th>
                <th scope="col">
                  <span className="ps-visually-hidden">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.matches.map((match) => {
                const home = sideTeam(match, 'HOME');
                const away = sideTeam(match, 'AWAY');
                const started = match.state.phase !== 'PRE_MATCH';
                const isLive = ['LIVE', 'PAUSED'].includes(match.status);
                return (
                  <tr key={match.id}>
                    <td data-label="Match">
                      <div className="fb-fixture">
                        <span>
                          {teamBadge(home, 'H')}
                          <b>{home?.name ?? 'TBD'}</b>
                        </span>
                        <span>
                          {teamBadge(away, 'A')}
                          <b>{away?.name ?? 'TBD'}</b>
                        </span>
                        <small>
                          {match.code}
                          {match.roundLabel ? ` · ${match.roundLabel}` : ''}
                        </small>
                      </div>
                    </td>
                    <td data-label="Score" className="tw-table__num">
                      {started ? (
                        <strong className="fb-score">
                          {match.state.score.HOME} – {match.state.score.AWAY}
                        </strong>
                      ) : (
                        <span className="tw-muted">—</span>
                      )}
                    </td>
                    <td data-label="Status">
                      <span
                        className={`tw-status ${isLive ? 'tw-status--warn' : match.status === 'COMPLETED' ? 'tw-status--ok' : 'tw-status--info'}`}
                      >
                        {isLive
                          ? `Live · ${phaseLabel[match.state.phase] ?? match.state.phase}`
                          : (phaseLabel[match.state.phase] ?? match.status)}
                      </span>
                    </td>
                    <td className="tw-table__actions">
                      <a className="tw-btn tw-btn--primary tw-btn--sm" href={scorerLink(match)}>
                        {match.status === 'COMPLETED' ? 'Open scorer' : 'Score match'}
                      </a>
                      <Link
                        className="tw-btn tw-btn--quiet tw-btn--sm"
                        href={`/tournaments/${data.tournament.slug}/matches/${match.id}/live`}
                        target="_blank"
                      >
                        Live page
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="tw-table__empty">
            No football fixtures yet. Create them from the Fixtures page.
          </p>
        )}
      </section>

      <section className="tw-panel">
        <div className="tw-panel__head">
          <div>
            <h2>Points table</h2>
            <p>Updated automatically when a match is completed.</p>
          </div>
        </div>
        {data.standings.length ? (
          <table className="tw-table fb-table">
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">Team</th>
                <th scope="col">P</th>
                <th scope="col">W</th>
                <th scope="col">D</th>
                <th scope="col">L</th>
                <th scope="col">GF</th>
                <th scope="col">GA</th>
                <th scope="col">GD</th>
                <th scope="col">Pts</th>
              </tr>
            </thead>
            <tbody>
              {data.standings.map((row) => (
                <tr key={row.teamId}>
                  <td data-label="#">{row.rank}</td>
                  <td data-label="Team">
                    <div className="tw-team">
                      {teamBadge(row.team, 'T')}
                      <span className="tw-team__name">{row.team?.name ?? 'Team'}</span>
                    </div>
                  </td>
                  <td data-label="P">{row.played}</td>
                  <td data-label="W">{row.won}</td>
                  <td data-label="D">{row.drawn}</td>
                  <td data-label="L">{row.lost}</td>
                  <td data-label="GF">{row.goalsFor}</td>
                  <td data-label="GA">{row.goalsAgainst}</td>
                  <td data-label="GD">
                    {row.goalDifference > 0 ? `+${row.goalDifference}` : row.goalDifference}
                  </td>
                  <td data-label="Pts">
                    <strong>{row.points}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="tw-table__empty">The table fills in once teams have fixtures.</p>
        )}
      </section>

      <div className="fb-leaders">
        <section className="tw-panel">
          <div className="tw-panel__head">
            <div>
              <h2>Top scorers</h2>
            </div>
          </div>
          <ol className="fb-leader-list">
            {data.topScorers.slice(0, 10).map((row) => (
              <li key={row.playerId}>
                <span>{row.player?.displayName ?? 'Player'}</span>
                <small>{row.assists ? `${row.assists} assists` : ''}</small>
                <b>{row.goals}</b>
              </li>
            ))}
            {!data.topScorers.length ? <li className="tw-muted">No goals yet.</li> : null}
          </ol>
        </section>
        <section className="tw-panel">
          <div className="tw-panel__head">
            <div>
              <h2>Clean sheets</h2>
            </div>
          </div>
          <ol className="fb-leader-list">
            {data.cleanSheets.slice(0, 10).map((row) => (
              <li key={row.playerId}>
                <span>{row.player?.displayName ?? 'Player'}</span>
                <small />
                <b>{row.cleanSheets}</b>
              </li>
            ))}
            {!data.cleanSheets.length ? <li className="tw-muted">None yet.</li> : null}
          </ol>
        </section>
        <section className="tw-panel">
          <div className="tw-panel__head">
            <div>
              <h2>Discipline</h2>
            </div>
          </div>
          <ol className="fb-leader-list">
            {(data.discipline ?? []).slice(0, 10).map((row) => (
              <li key={row.playerId}>
                <span>{row.player?.displayName ?? 'Player'}</span>
                <small>
                  {row.suspensionMatches ? (
                    <em className="fb-ban">Banned {row.suspensionMatches}</em>
                  ) : null}
                </small>
                <b className="fb-cards">
                  {row.yellowCards ? <i className="fb-card fb-card--y">{row.yellowCards}</i> : null}
                  {row.redCards ? <i className="fb-card fb-card--r">{row.redCards}</i> : null}
                </b>
              </li>
            ))}
            {!data.discipline?.length ? <li className="tw-muted">No cards yet.</li> : null}
          </ol>
        </section>
      </div>
    </OrganizerDashboardShell>
  );
}
