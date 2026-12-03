'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api-client';
import {
  PlayerAvatar,
  SiteFooter,
  SiteHeader,
  SportIcon,
  playerPhotoUrl,
  roleLabel,
} from '../../public-site';

type TeamRef = { id: string; name: string; shortName: string | null; primaryColor: string | null };
type LineBase = {
  matchId: string;
  matchCode: string;
  date: string | null;
  tournament: { name: string; slug: string };
  team: TeamRef;
  opponent: TeamRef;
};
type CricketLine = LineBase & {
  result: 'W' | 'L' | 'T' | 'NR';
  batted: boolean;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  out: boolean;
  bowled: boolean;
  wickets: number;
  ballsBowled: number;
  runsConceded: number;
  catches: number;
  stumpings: number;
  playerOfMatch: boolean;
};
type FootballLine = LineBase & {
  result: 'W' | 'D' | 'L';
  score: { for: number; against: number };
  started: boolean;
  goals: number;
  assists: number;
  yellowCards: number;
  redCards: number;
  cleanSheet: boolean;
};
type CricketCareer = {
  matches: number;
  wins: number;
  innings: number;
  runs: number;
  notOuts: number;
  highestScore: string | null;
  battingAverage: number | null;
  strikeRate: number | null;
  fifties: number;
  hundreds: number;
  fours: number;
  sixes: number;
  wickets: number;
  bestBowling: string | null;
  economy: number | null;
  bowlingAverage: number | null;
  catches: number;
  stumpings: number;
  playerOfMatchAwards: number;
};
type FootballCareer = {
  matches: number;
  starts: number;
  wins: number;
  draws: number;
  losses: number;
  goals: number;
  assists: number;
  goalsPerMatch: number | null;
  yellowCards: number;
  redCards: number;
  cleanSheets: number;
};
type Profile = {
  id: string;
  code: string;
  displayName: string;
  nameBn: string | null;
  city: string | null;
  country: string | null;
  birthYear: number | null;
  bio: string | null;
  primaryRole: string | null;
  battingStyle: string | null;
  bowlingStyle: string | null;
  preferredFoot: string | null;
  preferredNumber: number | null;
  contactPhone: string | null;
  contactWhatsapp: string | null;
  contactEmail: string | null;
  facebookUrl: string | null;
  createdAt: string;
  sport: 'cricket' | 'football';
  photoVersion: number | null;
};
/** wa.me wants the full international number with digits only. */
function whatsappLink(number: string, country: string | null) {
  let digits = number.replace(/\D/g, '');
  if (!number.trim().startsWith('+') && digits.startsWith('0') && country === 'BD') {
    digits = `88${digits}`;
  }
  return `https://wa.me/${digits}`;
}

function ContactLinks({ profile }: { profile: Profile }) {
  const links = [
    profile.contactPhone
      ? {
          key: 'phone',
          label: 'Call',
          value: profile.contactPhone,
          href: `tel:${profile.contactPhone.replace(/[\s-]/g, '')}`,
        }
      : null,
    profile.contactWhatsapp
      ? {
          key: 'whatsapp',
          label: 'WhatsApp',
          value: profile.contactWhatsapp,
          href: whatsappLink(profile.contactWhatsapp, profile.country),
        }
      : null,
    profile.contactEmail
      ? {
          key: 'email',
          label: 'Email',
          value: profile.contactEmail,
          href: `mailto:${profile.contactEmail}`,
        }
      : null,
    profile.facebookUrl
      ? {
          key: 'facebook',
          label: 'Facebook',
          value: profile.facebookUrl.replace(/^https:\/\/(www\.|m\.)?/, ''),
          href: profile.facebookUrl,
        }
      : null,
  ].filter((link) => link !== null);
  if (!links.length) return null;
  return (
    <ul className="pp-contact" aria-label="Contact">
      {links.map((link) => (
        <li key={link.key}>
          <a
            href={link.href}
            className={`pp-contact__link pp-contact__link--${link.key}`}
            {...(link.key === 'whatsapp' || link.key === 'facebook'
              ? { target: '_blank', rel: 'noopener noreferrer' }
              : {})}
          >
            <b>{link.label}</b>
            <span>{link.value}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

type ProfileData = {
  profile: Profile;
  career: CricketCareer | FootballCareer;
  tournaments: Array<{
    tournament: { name: string; slug: string };
    team: TeamRef;
    totals: CricketCareer | FootballCareer;
  }>;
  teams: Array<{
    tournament: { name: string; slug: string; status: string };
    team: TeamRef;
    number: number | string | null;
    isCaptain: boolean;
  }>;
  matches: Array<CricketLine | FootballLine>;
};

const shortDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '';
const fullDate = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : 'Date not set';
const fixed = (value: number | null, places = 2) => (value === null ? '–' : value.toFixed(places));
const resultWord = { W: 'Won', L: 'Lost', D: 'Drew', T: 'Tied', NR: 'No result' } as const;

/** One measure per chart: a bar per match, oldest on the left, with a hover/focus tooltip. */
function MatchBars({
  title,
  unit,
  lines,
  value,
  detail,
}: {
  title: string;
  unit: string;
  lines: LineBase[];
  value: (line: LineBase) => number;
  detail: (line: LineBase) => string;
}) {
  const recent = lines.slice(0, 20).reverse();
  const max = Math.max(1, ...recent.map(value));
  const ticks = max <= 4 ? [max] : [Math.round(max / 2), max];
  return (
    <figure className="pp-chart">
      <figcaption>
        <strong>{title}</strong>
        <span>{recent.length === 1 ? 'Last match' : `Last ${recent.length} matches`}</span>
      </figcaption>
      <div className="pp-chart__plot">
        <div className="pp-chart__axis" aria-hidden="true">
          {ticks
            .slice()
            .reverse()
            .map((tick) => (
              <span key={tick} style={{ bottom: `${(tick / max) * 100}%` }}>
                {tick}
              </span>
            ))}
        </div>
        <ol className="pp-chart__bars">
          {recent.map((line) => {
            const amount = value(line);
            return (
              <li key={line.matchId} tabIndex={0} aria-label={`${detail(line)}`}>
                <span
                  className={`pp-chart__bar${amount ? '' : ' is-zero'}`}
                  style={{ height: `${(amount / max) * 100}%` }}
                />
                <span className="pp-chart__tip" role="tooltip">
                  <b>
                    {amount} {unit}
                  </b>
                  {detail(line)}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
      <div className="pp-chart__dates" aria-hidden="true">
        <span>{shortDate(recent[0]?.date ?? null)}</span>
        <span>{shortDate(recent.at(-1)?.date ?? null)}</span>
      </div>
    </figure>
  );
}

function Stat({
  label,
  value,
  note,
}: {
  label: string;
  value: string | number;
  note?: string | undefined;
}) {
  return (
    <div className="pp-stat">
      <dt>{label}</dt>
      <dd>
        {value}
        {note ? <small>{note}</small> : null}
      </dd>
    </div>
  );
}

export function PlayerProfileClient({ apiUrl, code }: { apiUrl: string; code: string }) {
  const [data, setData] = useState<ProfileData>();
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    apiRequest<ProfileData>(apiUrl, `/public/players/${encodeURIComponent(code)}`)
      .then(setData)
      .catch((caught: unknown) =>
        setError(caught instanceof Error ? caught.message : 'Player not found.'),
      );
  }, [apiUrl, code]);

  async function copyId() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  if (!data)
    return (
      <div className="hp">
        <SiteHeader apiUrl={apiUrl} current="players" />
        <main className="hp-main pl-main">
          {error ? (
            <div className="lw-empty">
              <h2>No player with the ID {code}</h2>
              <p>
                Check the ID, or <Link href="/players">search players by name</Link>.
              </p>
            </div>
          ) : (
            <p className="pp-loading">Loading player…</p>
          )}
        </main>
        <SiteFooter />
      </div>
    );

  const { profile } = data;
  const cricket = profile.sport === 'cricket';
  const age = profile.birthYear ? new Date().getFullYear() - profile.birthYear : null;
  const facts = [
    roleLabel(profile.primaryRole),
    cricket && profile.battingStyle
      ? profile.battingStyle === 'LEFT_HAND'
        ? 'Left-hand bat'
        : 'Right-hand bat'
      : null,
    cricket ? profile.bowlingStyle : null,
    !cricket && profile.preferredFoot
      ? profile.preferredFoot === 'BOTH'
        ? 'Both feet'
        : `${profile.preferredFoot === 'LEFT' ? 'Left' : 'Right'} foot`
      : null,
    age ? `${age} years` : null,
    profile.city,
  ].filter(Boolean);
  const form = data.matches.slice(0, 5);

  return (
    <div className="hp">
      <SiteHeader apiUrl={apiUrl} current="players" />

      <section className="pp-hero">
        <div className="pp-hero__inner">
          <PlayerAvatar
            name={profile.displayName}
            code={profile.code}
            photoUrl={playerPhotoUrl(apiUrl, profile.code, profile.photoVersion)}
            size="lg"
          />
          <div className="pp-hero__text">
            <p className="pp-hero__sport">
              <SportIcon sport={profile.sport} />
              {cricket ? 'Cricket' : 'Football'}
              {profile.preferredNumber !== null ? <span>#{profile.preferredNumber}</span> : null}
            </p>
            <h1>{profile.displayName}</h1>
            {profile.nameBn ? <p className="pp-hero__bn">{profile.nameBn}</p> : null}
            {facts.length ? <p className="pp-hero__facts">{facts.join(', ')}</p> : null}
            {profile.bio ? <p className="pp-hero__bio">{profile.bio}</p> : null}
            <ContactLinks profile={profile} />
          </div>
          <div className="pp-id">
            <span>PlaySync ID</span>
            <button type="button" onClick={() => void copyId()} aria-label={`Copy ID ${code}`}>
              <code>{profile.code}</code>
              <small aria-live="polite">{copied ? 'Copied' : 'Copy'}</small>
            </button>
          </div>
        </div>
      </section>

      <main className="hp-main pp-main">
        <section aria-labelledby="career-title">
          <div className="pp-head">
            <h2 id="career-title">Career</h2>
            {form.length ? (
              <p className="pp-form" aria-label="Last five results, newest first">
                <span>Form</span>
                {form.map((line) => (
                  <i
                    key={line.matchId}
                    className={`pp-form--${line.result}`}
                    title={resultWord[line.result]}
                  >
                    {line.result}
                  </i>
                ))}
              </p>
            ) : null}
          </div>
          {cricket
            ? (() => {
                const c = data.career as CricketCareer;
                return (
                  <>
                    <dl className="pp-stats">
                      <Stat label="Matches" value={c.matches} note={`${c.wins} won`} />
                      <Stat label="Runs" value={c.runs} note={`${c.innings} innings`} />
                      <Stat label="Highest" value={c.highestScore ?? '–'} />
                      <Stat label="Average" value={fixed(c.battingAverage)} />
                      <Stat label="Strike rate" value={fixed(c.strikeRate)} />
                      <Stat
                        label="Wickets"
                        value={c.wickets}
                        note={c.bestBowling ? `best ${c.bestBowling}` : undefined}
                      />
                      <Stat label="Economy" value={fixed(c.economy)} />
                      <Stat label="Catches" value={c.catches + c.stumpings} />
                    </dl>
                    <p className="pp-extra">
                      {c.fifties} fifties, {c.hundreds} hundreds, {c.fours} fours, {c.sixes} sixes,{' '}
                      {c.notOuts} not outs, {c.playerOfMatchAwards} player of the match{' '}
                      {c.playerOfMatchAwards === 1 ? 'award' : 'awards'}.
                    </p>
                  </>
                );
              })()
            : (() => {
                const f = data.career as FootballCareer;
                return (
                  <>
                    <dl className="pp-stats">
                      <Stat
                        label="Matches"
                        value={f.matches}
                        note={`${f.starts} ${f.starts === 1 ? 'start' : 'starts'}`}
                      />
                      <Stat label="Goals" value={f.goals} />
                      <Stat label="Assists" value={f.assists} />
                      <Stat label="Goals per match" value={fixed(f.goalsPerMatch)} />
                      <Stat
                        label="Won"
                        value={f.wins}
                        note={`${f.draws} drawn, ${f.losses} lost`}
                      />
                      <Stat label="Clean sheets" value={f.cleanSheets} />
                      <Stat label="Yellow cards" value={f.yellowCards} />
                      <Stat label="Red cards" value={f.redCards} />
                    </dl>
                  </>
                );
              })()}
        </section>

        {data.matches.length ? (
          <section className="pp-charts" aria-label="Match by match">
            {cricket ? (
              <>
                <MatchBars
                  title="Runs per match"
                  unit="runs"
                  lines={data.matches}
                  value={(line) => (line as CricketLine).runs}
                  detail={(line) => {
                    const l = line as CricketLine;
                    return `${l.batted ? `${l.runs}${l.out ? '' : '*'} off ${l.balls}` : 'Did not bat'} v ${l.opponent.name}, ${fullDate(l.date)}`;
                  }}
                />
                {(data.career as CricketCareer).wickets ||
                data.matches.some((line) => (line as CricketLine).bowled) ? (
                  <MatchBars
                    title="Wickets per match"
                    unit="wickets"
                    lines={data.matches}
                    value={(line) => (line as CricketLine).wickets}
                    detail={(line) => {
                      const l = line as CricketLine;
                      return `${l.bowled ? `${l.wickets}/${l.runsConceded}` : 'Did not bowl'} v ${l.opponent.name}, ${fullDate(l.date)}`;
                    }}
                  />
                ) : null}
              </>
            ) : (
              <>
                <MatchBars
                  title="Goals per match"
                  unit="goals"
                  lines={data.matches}
                  value={(line) => (line as FootballLine).goals}
                  detail={(line) => {
                    const l = line as FootballLine;
                    return `${l.score.for}-${l.score.against} v ${l.opponent.name}, ${fullDate(l.date)}`;
                  }}
                />
                <MatchBars
                  title="Assists per match"
                  unit="assists"
                  lines={data.matches}
                  value={(line) => (line as FootballLine).assists}
                  detail={(line) => {
                    const l = line as FootballLine;
                    return `${l.score.for}-${l.score.against} v ${l.opponent.name}, ${fullDate(l.date)}`;
                  }}
                />
              </>
            )}
          </section>
        ) : (
          <div className="lw-empty">
            <h2>No matches yet</h2>
            <p>
              Stats appear here after {profile.displayName.split(' ')[0]} plays a finished match in
              a public PlaySync tournament. Organizers add players with the ID {profile.code}.
            </p>
          </div>
        )}

        {data.tournaments.length ? (
          <section aria-labelledby="tournaments-title">
            <h2 id="tournaments-title" className="pp-title">
              By tournament
            </h2>
            <div className="pp-table-wrap">
              <table className="pp-table">
                <thead>
                  {cricket ? (
                    <tr>
                      <th scope="col">Tournament</th>
                      <th scope="col">M</th>
                      <th scope="col">Runs</th>
                      <th scope="col">HS</th>
                      <th scope="col">Avg</th>
                      <th scope="col">SR</th>
                      <th scope="col">Wkts</th>
                      <th scope="col">Econ</th>
                    </tr>
                  ) : (
                    <tr>
                      <th scope="col">Tournament</th>
                      <th scope="col">M</th>
                      <th scope="col">Goals</th>
                      <th scope="col">Assists</th>
                      <th scope="col">W-D-L</th>
                      <th scope="col">Cards</th>
                    </tr>
                  )}
                </thead>
                <tbody>
                  {data.tournaments.map((row) => {
                    const name = (
                      <th scope="row">
                        <Link href={`/tournaments/${encodeURIComponent(row.tournament.slug)}`}>
                          {row.tournament.name}
                        </Link>
                        <small>{row.team.name}</small>
                      </th>
                    );
                    if (cricket) {
                      const t = row.totals as CricketCareer;
                      return (
                        <tr key={row.tournament.slug}>
                          {name}
                          <td>{t.matches}</td>
                          <td>{t.runs}</td>
                          <td>{t.highestScore ?? '–'}</td>
                          <td>{fixed(t.battingAverage)}</td>
                          <td>{fixed(t.strikeRate)}</td>
                          <td>{t.wickets}</td>
                          <td>{fixed(t.economy)}</td>
                        </tr>
                      );
                    }
                    const t = row.totals as FootballCareer;
                    return (
                      <tr key={row.tournament.slug}>
                        {name}
                        <td>{t.matches}</td>
                        <td>{t.goals}</td>
                        <td>{t.assists}</td>
                        <td>
                          {t.wins}-{t.draws}-{t.losses}
                        </td>
                        <td>{t.yellowCards + t.redCards}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        {data.matches.length ? (
          <section aria-labelledby="matches-title">
            <h2 id="matches-title" className="pp-title">
              Match log
            </h2>
            <ul className="pp-log">
              {data.matches.map((line) => {
                const c = line as CricketLine;
                const f = line as FootballLine;
                return (
                  <li key={line.matchId}>
                    <Link
                      href={`/tournaments/${encodeURIComponent(line.tournament.slug)}/matches/${line.matchId}/live`}
                    >
                      <i
                        className={`pp-result pp-form--${line.result}`}
                        title={resultWord[line.result]}
                      >
                        {line.result}
                      </i>
                      <span className="pp-log__match">
                        <strong>
                          {line.team.shortName ?? line.team.name} v{' '}
                          {line.opponent.shortName ?? line.opponent.name}
                          {cricket ? '' : ` ${f.score.for}-${f.score.against}`}
                        </strong>
                        <small>
                          {fullDate(line.date)}, {line.tournament.name}
                        </small>
                      </span>
                      <span className="pp-log__figures">
                        {cricket ? (
                          <>
                            <b>{c.batted ? `${c.runs}${c.out ? '' : '*'}` : 'DNB'}</b>
                            {c.batted ? <small>({c.balls})</small> : null}
                            {c.bowled ? (
                              <b>
                                {c.wickets}/{c.runsConceded}
                              </b>
                            ) : null}
                            {c.playerOfMatch ? <em>Player of the match</em> : null}
                          </>
                        ) : (
                          <>
                            {f.goals ? (
                              <b>
                                {f.goals} {f.goals === 1 ? 'goal' : 'goals'}
                              </b>
                            ) : null}
                            {f.assists ? (
                              <b>
                                {f.assists} {f.assists === 1 ? 'assist' : 'assists'}
                              </b>
                            ) : null}
                            {f.yellowCards ? (
                              <i className="fb-card fb-card--y" title="Yellow card" />
                            ) : null}
                            {f.redCards ? (
                              <i className="fb-card fb-card--r" title="Red card" />
                            ) : null}
                            {!f.goals && !f.assists ? (
                              <small>{f.started ? 'Started' : 'Sub'}</small>
                            ) : null}
                          </>
                        )}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {data.teams.length ? (
          <section aria-labelledby="teams-title">
            <h2 id="teams-title" className="pp-title">
              Teams
            </h2>
            <ul className="pp-teams">
              {data.teams.map((entry) => (
                <li key={`${entry.tournament.slug}-${entry.team.id}`}>
                  <span
                    className="hp-crest"
                    style={{ background: entry.team.primaryColor ?? '#3a4a43' }}
                    aria-hidden="true"
                  >
                    {(entry.team.shortName ?? entry.team.name).slice(0, 3).toUpperCase()}
                  </span>
                  <span>
                    <strong>
                      {entry.team.name}
                      {entry.isCaptain ? ' (captain)' : ''}
                    </strong>
                    <small>
                      <Link href={`/tournaments/${encodeURIComponent(entry.tournament.slug)}`}>
                        {entry.tournament.name}
                      </Link>
                      {entry.number !== null ? `, #${entry.number}` : ''}
                    </small>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </main>

      <SiteFooter />
    </div>
  );
}
