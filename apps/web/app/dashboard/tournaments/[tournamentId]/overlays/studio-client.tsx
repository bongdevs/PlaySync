'use client';

import {
  defaultOverlayConfig,
  onAirGraphics,
  overlaySizes,
  overlayKinds,
  type OnAirGraphic,
  type OverlayConfig,
  type OverlayKind,
  type OverlayTheme,
} from '@playsync/overlay-sdk';
import { Badge, Breadcrumb, OrganizerDashboardShell, Skeleton } from '@playsync/ui';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { apiRequest } from '../../../../lib/api-client';
import type { CurrentUser } from '../../types';

type Match = {
  id: string;
  code: string;
  name: string | null;
  status: string;
  participants: Array<{ team: { name: string; shortName: string | null } | null }>;
};
type OverlayRecord = {
  id: string;
  enabled: boolean;
  expiresAt: string | null;
  tokenHint: string;
  configuration: OverlayConfig;
  baseUrl: string | null;
  createdAt: string;
  rotatedAt: string | null;
  lastUsedAt: string | null;
  token?: string;
};
type Branding = { tournamentLogo: boolean; sponsors: Array<{ name: string; hasLogo: boolean }> };
type StudioTeam = {
  id: string;
  name: string;
  shortName: string | null;
  color: string | null;
  hasLogo: boolean;
  players: Array<{
    id: string;
    name: string;
    jerseyNumber: number | null;
    captain: boolean;
    hasPhoto: boolean;
  }>;
};

type GraphicInfo = { label: string; hint: string; group: 'live' | 'full' | 'info' };

const cricketGraphicInfo: Record<OnAirGraphic, GraphicInfo | null> = {
  batters: { label: 'Batters', hint: 'Both batters with photos', group: 'live' },
  bowler: { label: 'Bowler', hint: 'Figures and this over', group: 'live' },
  'last-over': { label: 'This over', hint: 'Ball by ball', group: 'live' },
  partnership: { label: 'Partnership', hint: 'Current stand', group: 'live' },
  equation: { label: 'Runs needed', hint: 'Need X runs from Y balls', group: 'live' },
  chase: { label: 'Chase / projection', hint: 'Need X from Y', group: 'live' },
  'player-card': { label: 'Player card', hint: 'Spotlight player', group: 'live' },
  'full-scorecard': { label: 'Scorecard', hint: 'Full innings card', group: 'full' },
  'playing-xi': { label: 'Playing XI', hint: 'Both team sheets', group: 'full' },
  'points-table': { label: 'Points table', hint: 'Standings', group: 'full' },
  'match-intro': { label: 'Match intro', hint: 'Team vs team', group: 'full' },
  'match-result': { label: 'Result', hint: 'Winner and POTM', group: 'full' },
  toss: { label: 'Toss', hint: 'Toss decision', group: 'info' },
  'lower-third': { label: 'Lower third', hint: 'Your own text', group: 'info' },
};

/** Football reuses the same slots with football graphics; cricket-only ones are hidden. */
const footballGraphicInfo: Record<OnAirGraphic, GraphicInfo | null> = {
  batters: { label: 'Goals', hint: 'Scorers and assists', group: 'live' },
  bowler: { label: 'Cards', hint: 'Bookings and red cards', group: 'live' },
  'last-over': { label: 'Key moments', hint: 'Latest goals, cards, subs', group: 'live' },
  partnership: { label: 'Match stats', hint: 'Shots, corners, fouls…', group: 'live' },
  'player-card': { label: 'Player card', hint: 'Spotlight player', group: 'live' },
  equation: { label: 'Score strip', hint: 'Score, period and clock', group: 'live' },
  chase: null,
  'full-scorecard': { label: 'Match summary', hint: 'Score, scorers and stats', group: 'full' },
  'playing-xi': { label: 'Line-ups', hint: 'Starting players, GK and captain', group: 'full' },
  'points-table': { label: 'League table', hint: 'P W D L GD Pts', group: 'full' },
  'match-intro': { label: 'Match intro', hint: 'Team vs team', group: 'full' },
  'match-result': { label: 'Full-time', hint: 'Final score and scorers', group: 'full' },
  toss: null,
  'lower-third': { label: 'Lower third', hint: 'Your own text', group: 'info' },
};

const footballSourceLabels: Record<OverlayKind, string> = {
  broadcast: 'All-in-one broadcast',
  scorebar: 'Scorebar',
  batters: 'Goals',
  bowler: 'Cards',
  'last-over': 'Key moments',
  partnership: 'Match stats',
  equation: 'Score strip',
  chase: 'Match stats (alt)',
  'full-scorecard': 'Match summary',
  'playing-xi': 'Line-ups',
  'points-table': 'League table',
  'match-intro': 'Match intro',
  toss: 'Score strip (alt)',
  'player-card': 'Player card',
  'match-result': 'Full-time result',
  'lower-third': 'Lower third',
  sponsor: 'Sponsor',
  'event-animation': 'Event animations',
};

const cricketSourceLabels: Record<OverlayKind, string> = {
  broadcast: 'All-in-one broadcast',
  scorebar: 'Scorebar',
  batters: 'Batters',
  bowler: 'Bowler',
  'last-over': 'This over',
  partnership: 'Partnership',
  equation: 'Runs needed',
  chase: 'Chase',
  'full-scorecard': 'Full scorecard',
  'playing-xi': 'Playing XI',
  'points-table': 'Points table',
  'match-intro': 'Match intro',
  toss: 'Toss',
  'player-card': 'Player card',
  'match-result': 'Match result',
  'lower-third': 'Lower third',
  sponsor: 'Sponsor',
  'event-animation': 'Event animations',
};

const themes: Array<{
  value: OverlayTheme;
  label: string;
  note: string;
  swatch: [string, string];
}> = [
  {
    value: 'international',
    label: 'International',
    note: 'Navy, TV standard',
    swatch: ['#16357a', '#06122e'],
  },
  { value: 'black', label: 'Black', note: 'Works on any pitch', swatch: ['#1d1d1f', '#000000'] },
  { value: 'emerald', label: 'Emerald', note: 'Green, classic', swatch: ['#0c6149', '#022a20'] },
  {
    value: 'midnight',
    label: 'Midnight',
    note: 'Indigo, night games',
    swatch: ['#20244a', '#090a1c'],
  },
  { value: 'broadcast', label: 'Crimson', note: 'Bold red', swatch: ['#9b1426', '#2c040a'] },
  { value: 'light', label: 'Light', note: 'Bright, daytime', swatch: ['#ffffff', '#dde3ea'] },
];

const accents = ['#f5b942', '#22d3ee', '#a3e635', '#f97316', '#e11d48', '#ffffff'];

type Tab = 'control' | 'design' | 'branding' | 'sources';

function Toggle({
  checked,
  onChange,
  label,
  hint,
  disabled,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <label className="os-toggle">
      <span>
        <strong>{label}</strong>
        {hint ? <small>{hint}</small> : null}
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <i aria-hidden="true" />
    </label>
  );
}

function Section({
  title,
  hint,
  children,
  actions,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <section className="os-section">
      <header>
        <div>
          <h3>{title}</h3>
          {hint ? <p>{hint}</p> : null}
        </div>
        {actions}
      </header>
      {children}
    </section>
  );
}

export function OverlayStudioClient({
  apiUrl,
  overlayUrl,
  tournamentId,
}: {
  apiUrl: string;
  overlayUrl: string;
  tournamentId: string;
}) {
  const [user, setUser] = useState<CurrentUser>();
  const [matches, setMatches] = useState<Match[]>([]);
  const [matchId, setMatchId] = useState('');
  const [overlay, setOverlay] = useState<OverlayRecord | null>();
  const [teams, setTeams] = useState<StudioTeam[]>([]);
  const [sport, setSport] = useState<'cricket' | 'football'>('cricket');
  const football = sport === 'football';
  const graphicInfo = football ? footballGraphicInfo : cricketGraphicInfo;
  const sourceLabels = football ? footballSourceLabels : cricketSourceLabels;
  const [branding, setBranding] = useState<Branding>({ tournamentLogo: false, sponsors: [] });
  const [secretBaseUrl, setSecretBaseUrl] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>('control');
  const [previewKind, setPreviewKind] = useState<OverlayKind>('broadcast');
  const [previewOnly, setPreviewOnly] = useState(false);
  const [lowerThird, setLowerThird] = useState({ title: '', subtitle: '' });
  const iframe = useRef<HTMLIFrameElement>(null);

  const orgId = user?.activeOrganizationId;
  const path = useMemo(() => {
    if (!orgId || !matchId) return '';
    return `/organizations/${orgId}/tournaments/${tournamentId}/matches/${matchId}/overlay`;
  }, [matchId, tournamentId, orgId]);

  const loadOverlay = useCallback(async () => {
    if (!path) return;
    const response = await apiRequest<{
      overlay: OverlayRecord | null;
      sport?: 'cricket' | 'football';
      teams?: StudioTeam[];
      branding?: Branding;
    }>(apiUrl, path);
    setOverlay(response.overlay);
    setTeams(response.teams ?? []);
    setSport(response.sport === 'football' ? 'football' : 'cricket');
    setBranding(response.branding ?? { tournamentLogo: false, sponsors: [] });
    if (response.overlay) setLowerThird(response.overlay.configuration.lowerThird);
    // Remembered on this browser (all tabs), since the server shows the link only once.
    setSecretBaseUrl(
      localStorage.getItem(`playsync-overlay-url:${matchId}`) ??
        sessionStorage.getItem(`playsync-overlay-url:${matchId}`) ??
        '',
    );
  }, [apiUrl, matchId, path]);

  useEffect(() => {
    void (async () => {
      try {
        const me = await apiRequest<CurrentUser>(apiUrl, '/auth/me');
        if (!me.activeOrganizationId) throw new Error('Choose an organization first.');
        const response = await apiRequest<{ items: Match[] }>(
          apiUrl,
          `/organizations/${me.activeOrganizationId}/tournaments/${tournamentId}/matches?pageSize=100`,
        );
        setUser(me);
        setMatches(response.items);
        const requested = new URLSearchParams(window.location.search).get('matchId');
        const live = response.items.find((match) => match.status === 'LIVE');
        setMatchId(
          response.items.some((match) => match.id === requested)
            ? (requested ?? '')
            : (live?.id ?? response.items[0]?.id ?? ''),
        );
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : 'Overlay studio could not be loaded.');
      }
    })();
  }, [apiUrl, tournamentId]);

  useEffect(() => {
    if (path)
      void loadOverlay().catch((caught: unknown) =>
        setError(caught instanceof Error ? caught.message : 'Overlay could not be loaded.'),
      );
  }, [loadOverlay, path]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3_000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  async function action(work: () => Promise<unknown>, success: string, reload = true) {
    setBusy(true);
    setError('');
    try {
      await work();
      if (success) setNotice(success);
      if (reload) await loadOverlay();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The action failed.');
    } finally {
      setBusy(false);
    }
  }

  /** Change some settings; the overlay in OBS updates within a second. */
  async function patch(configuration: Partial<OverlayConfig>, success = '') {
    if (!overlay) return;
    setOverlay({ ...overlay, configuration: { ...overlay.configuration, ...configuration } });
    await action(
      async () => {
        const updated = await apiRequest<OverlayRecord>(apiUrl, path, {
          method: 'PATCH',
          body: JSON.stringify({ configuration }),
        });
        setOverlay((current) =>
          current ? { ...current, ...updated, baseUrl: current.baseUrl } : current,
        );
      },
      success,
      false,
    );
  }

  async function issue(rotation = false) {
    await action(
      async () => {
        const response = await apiRequest<OverlayRecord>(
          apiUrl,
          `${path}/${rotation ? 'rotate' : 'issue'}`,
          { method: 'POST', body: '{}' },
        );
        if (!response.baseUrl) throw new Error('The secure URL was not returned.');
        localStorage.setItem(`playsync-overlay-url:${matchId}`, response.baseUrl);
        setSecretBaseUrl(response.baseUrl);
        setOverlay(response);
      },
      rotation
        ? 'New link created. Old OBS links stop working — paste the new one.'
        : 'Overlay link created.',
    );
  }

  /** Play a celebration: on air (OBS and this preview) or, for a rehearsal, here only. */
  function playAnimation(eventType: string) {
    if (previewOnly) {
      iframe.current?.contentWindow?.postMessage(
        { type: 'playsync.overlay.preview', eventType },
        overlayUrl,
      );
      return;
    }
    void action(
      () =>
        apiRequest(apiUrl, `${path}/cue`, { method: 'POST', body: JSON.stringify({ eventType }) }),
      '',
      false,
    );
  }

  function copy(text: string, what: string) {
    void navigator.clipboard.writeText(text).then(() => setNotice(`${what} copied.`));
  }

  const configuration = overlay?.configuration ?? defaultOverlayConfig;
  const selectedMatch = matches.find((match) => match.id === matchId);
  const previewSrc = secretBaseUrl ? `${secretBaseUrl}/${previewKind}?preview=1` : '';

  if (!user && !error) {
    return (
      <OrganizerDashboardShell>
        <Skeleton lines={10} />
      </OrganizerDashboardShell>
    );
  }

  const onAir = configuration.activeGraphic;

  return (
    <OrganizerDashboardShell>
      <Breadcrumb
        items={[
          { label: 'Workspace', href: '/dashboard' },
          { label: 'Tournaments', href: '/dashboard/tournaments' },
          { label: 'Tournament', href: `/dashboard/tournaments/${tournamentId}` },
          { label: 'Broadcast graphics' },
        ]}
      />

      <header className="os-top">
        <div className="os-top__title">
          <Badge tone="live">LIVE GRAPHICS</Badge>
          <h2>Broadcast control room</h2>
          <p>
            Put TV-style graphics on your stream. Add one link to OBS, then switch graphics from
            here.
          </p>
        </div>
        <div className="os-top__match">
          <label>
            <span>Match</span>
            <select value={matchId} onChange={(event) => setMatchId(event.target.value)}>
              {matches.map((match) => (
                <option key={match.id} value={match.id}>
                  {match.status === 'LIVE' ? '● ' : ''}
                  {match.code} —{' '}
                  {match.participants
                    .map((item) => item.team?.shortName ?? item.team?.name ?? 'TBC')
                    .join(' vs ')}
                </option>
              ))}
            </select>
          </label>
          {overlay ? (
            <span className={overlay.enabled ? 'os-pill os-pill--on' : 'os-pill'}>
              {overlay.enabled ? 'Link active' : 'Link paused'}
            </span>
          ) : null}
          {overlay ? (
            secretBaseUrl ? (
              <button
                type="button"
                className="os-btn os-btn--primary"
                onClick={() => copy(`${secretBaseUrl}/broadcast`, 'OBS link (all-in-one)')}
              >
                Copy OBS link
              </button>
            ) : (
              <button type="button" className="os-btn" onClick={() => setTab('sources')}>
                Get OBS link
              </button>
            )
          ) : null}
        </div>
      </header>

      {error ? (
        <p className="form-notice form-notice--error" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="os-toast" role="status">
          {notice}
        </p>
      ) : null}

      {overlay === null ? (
        <div className="os-start">
          <h3>Start broadcast graphics for {selectedMatch?.code ?? 'this match'}</h3>
          <p>
            We create a private link for OBS, vMix or any streaming software. Scores update on their
            own as the scorer records each ball or goal.
          </p>
          <button
            className="os-btn os-btn--primary"
            disabled={busy || !matchId}
            onClick={() => void issue(false)}
          >
            Create overlay link
          </button>
        </div>
      ) : overlay === undefined ? (
        <Skeleton lines={8} />
      ) : (
        <div className="os-grid">
          {/* ---------------- preview ---------------- */}
          <div className="os-preview">
            <div className="os-preview__bar">
              <select
                value={previewKind}
                onChange={(event) => setPreviewKind(event.target.value as OverlayKind)}
                aria-label="Preview source"
              >
                {overlayKinds.map((kind) => (
                  <option key={kind} value={kind}>
                    Preview: {sourceLabels[kind]}
                  </option>
                ))}
              </select>
              <span className="os-preview__live">
                {onAir ? (
                  <>
                    <i /> ON AIR: {graphicInfo[onAir]?.label ?? onAir}
                  </>
                ) : (
                  'Scorebar only'
                )}
              </span>
            </div>
            <div className="os-frame">
              {previewSrc ? (
                <iframe ref={iframe} src={previewSrc} title="Overlay preview" />
              ) : (
                <div className="os-frame__empty">
                  <strong>Preview needs the link on this browser</strong>
                  <span>
                    For security the private link is shown only once. Create a new link to see the
                    preview here (you will need to paste it into OBS again).
                  </span>
                  <button className="os-btn" disabled={busy} onClick={() => void issue(true)}>
                    Create new link
                  </button>
                </div>
              )}
            </div>
            <div className="os-tests">
              <span>Play animation:</span>
              {(football
                ? ['GOAL', 'YELLOW_CARD', 'RED_CARD', 'SUBSTITUTION', 'MATCH_RESULT']
                : ['FOUR', 'SIX', 'WICKET', 'FIFTY', 'HUNDRED', 'MATCH_RESULT']
              ).map((eventType) => (
                <button
                  key={eventType}
                  type="button"
                  className="os-chip"
                  disabled={previewOnly ? !previewSrc : busy}
                  onClick={() => playAnimation(eventType)}
                >
                  {eventType === 'MATCH_RESULT'
                    ? football
                      ? 'Full-time'
                      : 'Result'
                    : eventType.replace('_', ' ').toLowerCase()}
                </button>
              ))}
              <label className="os-tests__mode">
                <input
                  type="checkbox"
                  checked={previewOnly}
                  onChange={(event) => setPreviewOnly(event.target.checked)}
                />
                Preview only (not on air)
              </label>
            </div>
          </div>

          {/* ---------------- panel ---------------- */}
          <div className="os-panel">
            <nav className="os-tabs" role="tablist">
              {(
                [
                  ['control', 'On air'],
                  ['design', 'Look'],
                  ['branding', 'Logos & sponsors'],
                  ['sources', 'OBS links'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  role="tab"
                  aria-selected={tab === value}
                  className={tab === value ? 'is-active' : ''}
                  onClick={() => setTab(value)}
                >
                  {label}
                </button>
              ))}
            </nav>

            {tab === 'control' ? (
              <>
                <Section
                  title="Graphic on air"
                  hint="One click shows it on the stream. Click again (or Clear) to take it off."
                  actions={
                    <button
                      className="os-btn os-btn--sm"
                      disabled={!onAir || busy}
                      onClick={() => void patch({ activeGraphic: null })}
                    >
                      Clear
                    </button>
                  }
                >
                  {(['live', 'full', 'info'] as const).map((group) => (
                    <div className="os-pad" key={group}>
                      <h4>
                        {group === 'live'
                          ? 'During play'
                          : group === 'full'
                            ? 'Full screen'
                            : 'Other'}
                      </h4>
                      <div className="os-pad__grid">
                        {onAirGraphics
                          .filter((graphic) => graphicInfo[graphic]?.group === group)
                          .map((graphic) => (
                            <button
                              key={graphic}
                              type="button"
                              className={onAir === graphic ? 'os-cue is-on' : 'os-cue'}
                              onClick={() =>
                                void patch({ activeGraphic: onAir === graphic ? null : graphic })
                              }
                            >
                              <strong>{graphicInfo[graphic]?.label}</strong>
                              <small>
                                {onAir === graphic
                                  ? 'On air — click to hide'
                                  : graphicInfo[graphic]?.hint}
                              </small>
                            </button>
                          ))}
                      </div>
                    </div>
                  ))}
                </Section>

                <Section
                  title="Automatic"
                  hint="Switch these on or off any time; OBS updates within a second."
                >
                  <Toggle
                    label="Scorebar"
                    hint="The score strip at the bottom. Hidden while a full-screen graphic is on."
                    checked={configuration.showScorebar}
                    onChange={(value) => void patch({ showScorebar: value })}
                  />
                  <Toggle
                    label="Auto animations from the scorer"
                    hint={
                      football
                        ? 'When the scorer records a goal, card or substitution, OBS plays it. Half-time and full-time too.'
                        : 'When the scorer taps 4, 6 or a wicket (bowled, caught, run out…), OBS plays it. Fifty and hundred too.'
                    }
                    checked={configuration.autoEvents}
                    onChange={(value) => void patch({ autoEvents: value })}
                  />
                  {football ? null : (
                    <Toggle
                      label="Runs needed in the chase"
                      hint="Second innings: “CTK need 25 runs from 18 balls” sits on top of the scorebar."
                      checked={configuration.autoEquation}
                      onChange={(value) => void patch({ autoEquation: value })}
                    />
                  )}
                  <Toggle
                    label="Sponsor on scorebar"
                    hint="Sponsor logos rotate at the end of the scorebar."
                    checked={configuration.sponsorOnScorebar}
                    onChange={(value) => void patch({ sponsorOnScorebar: value })}
                  />
                </Section>

                <Section
                  title="Player card"
                  hint={
                    football
                      ? 'Who the Player card shows. Empty = the latest goal scorer.'
                      : 'Who the Player card shows. Empty = the batter on strike.'
                  }
                >
                  <select
                    className="os-input"
                    value={configuration.spotlightPlayerId ?? ''}
                    onChange={(event) =>
                      void patch({ spotlightPlayerId: event.target.value || null })
                    }
                  >
                    <option value="">
                      {football ? 'Latest goal scorer (automatic)' : 'Batter on strike (automatic)'}
                    </option>
                    {teams.map((team) => (
                      <optgroup key={team.id} label={team.name}>
                        {team.players.map((player) => (
                          <option key={player.id} value={player.id}>
                            {player.jerseyNumber ? `#${player.jerseyNumber} ` : ''}
                            {player.name}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </Section>

                <Section
                  title="Lower third"
                  hint="Any message: a guest, a break, a milestone, a welcome."
                >
                  <form
                    className="os-l3"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void patch(
                        { lowerThird, activeGraphic: 'lower-third' },
                        'Lower third is on air.',
                      );
                    }}
                  >
                    <input
                      className="os-input"
                      placeholder="Title, e.g. RAIN DELAY"
                      maxLength={80}
                      value={lowerThird.title}
                      onChange={(event) =>
                        setLowerThird({ ...lowerThird, title: event.target.value })
                      }
                    />
                    <input
                      className="os-input"
                      placeholder="Subtitle, e.g. Play resumes at 3:30 PM"
                      maxLength={140}
                      value={lowerThird.subtitle}
                      onChange={(event) =>
                        setLowerThird({ ...lowerThird, subtitle: event.target.value })
                      }
                    />
                    <button className="os-btn os-btn--primary" disabled={busy}>
                      Show on air
                    </button>
                  </form>
                </Section>
              </>
            ) : null}

            {tab === 'design' ? (
              <>
                <Section
                  title="Theme"
                  hint="Pick what suits your stream. Changes go live immediately."
                >
                  <div className="os-themes">
                    {themes.map((theme) => (
                      <button
                        key={theme.value}
                        type="button"
                        className={
                          configuration.theme === theme.value ? 'os-theme is-on' : 'os-theme'
                        }
                        onClick={() => void patch({ theme: theme.value })}
                      >
                        <span
                          className="os-theme__swatch"
                          style={{
                            background: `linear-gradient(180deg, ${theme.swatch[0]} 0 62%, ${theme.swatch[1]} 62%)`,
                          }}
                        >
                          <i style={{ background: configuration.accentColor }} />
                        </span>
                        <strong>{theme.label}</strong>
                        <small>{theme.note}</small>
                      </button>
                    ))}
                  </div>
                </Section>

                <Section
                  title="Highlight colour"
                  hint="Used for headings, the strike dot and key numbers."
                >
                  <div className="os-swatches">
                    {accents.map((color) => (
                      <button
                        key={color}
                        type="button"
                        aria-label={`Use ${color}`}
                        className={configuration.accentColor === color ? 'is-on' : ''}
                        style={{ background: color }}
                        onClick={() => void patch({ accentColor: color })}
                      />
                    ))}
                    <label className="os-swatches__custom">
                      Custom
                      <input
                        type="color"
                        value={configuration.accentColor}
                        onChange={(event) => void patch({ accentColor: event.target.value })}
                      />
                    </label>
                  </div>
                  <Toggle
                    label="Use each team's own colour"
                    hint="From Team settings. Off = the two colours below."
                    checked={configuration.teamColors}
                    onChange={(value) => void patch({ teamColors: value })}
                  />
                  {!configuration.teamColors ? (
                    <div className="os-row">
                      <label className="os-field">
                        <span>Home</span>
                        <input
                          type="color"
                          value={configuration.homeColor}
                          onChange={(event) => void patch({ homeColor: event.target.value })}
                        />
                      </label>
                      <label className="os-field">
                        <span>Away</span>
                        <input
                          type="color"
                          value={configuration.awayColor}
                          onChange={(event) => void patch({ awayColor: event.target.value })}
                        />
                      </label>
                    </div>
                  ) : null}
                </Section>

                <Section
                  title="Graphics size"
                  hint="Large reads best for viewers on phones. Full-screen cards always fit the frame."
                >
                  <div className="os-sizes">
                    {overlaySizes.map((size) => {
                      const nearest = overlaySizes.reduce((best, item) =>
                        Math.abs(item.scale - configuration.scale) <
                        Math.abs(best.scale - configuration.scale)
                          ? item
                          : best,
                      );
                      return (
                        <button
                          key={size.value}
                          type="button"
                          className={nearest.value === size.value ? 'os-size is-on' : 'os-size'}
                          onClick={() => void patch({ scale: size.scale })}
                        >
                          <span className={`os-size__demo os-size__demo--${size.value}`}>
                            <i />
                          </span>
                          <strong>{size.label}</strong>
                        </button>
                      );
                    })}
                  </div>
                </Section>

                <Section title="Size and position">
                  <div className="os-row">
                    <label className="os-field">
                      <span>Scorebar</span>
                      <div className="os-seg">
                        {(['bottom', 'top'] as const).map((value) => (
                          <button
                            key={value}
                            type="button"
                            className={configuration.position === value ? 'is-on' : ''}
                            onClick={() => void patch({ position: value })}
                          >
                            {value === 'bottom' ? 'Bottom' : 'Top'}
                          </button>
                        ))}
                      </div>
                    </label>
                    <label className="os-field">
                      <span>Small cards</span>
                      <div className="os-seg">
                        {(['left', 'center', 'right'] as const).map((value) => (
                          <button
                            key={value}
                            type="button"
                            className={configuration.horizontal === value ? 'is-on' : ''}
                            onClick={() => void patch({ horizontal: value })}
                          >
                            {value[0]!.toUpperCase() + value.slice(1)}
                          </button>
                        ))}
                      </div>
                    </label>
                  </div>
                  <label className="os-range">
                    <span>
                      Fine-tune size <b>{Math.round(configuration.scale * 100)}%</b>
                    </span>
                    <input
                      type="range"
                      min="0.6"
                      max="1.8"
                      step="0.05"
                      defaultValue={configuration.scale}
                      key={`scale-${overlay.id}-${configuration.scale}`}
                      onMouseUp={(event) =>
                        void patch({ scale: Number(event.currentTarget.value) })
                      }
                      onKeyUp={(event) => void patch({ scale: Number(event.currentTarget.value) })}
                      onTouchEnd={(event) =>
                        void patch({ scale: Number(event.currentTarget.value) })
                      }
                    />
                  </label>
                  <label className="os-range">
                    <span>
                      Edge margin <b>{configuration.safeAreaY}%</b>
                    </span>
                    <input
                      type="range"
                      min="0"
                      max="10"
                      step="0.5"
                      defaultValue={configuration.safeAreaY}
                      key={`safe-${overlay.id}`}
                      onMouseUp={(event) => {
                        const value = Number(event.currentTarget.value);
                        void patch({ safeAreaX: value, safeAreaY: value });
                      }}
                      onKeyUp={(event) => {
                        const value = Number(event.currentTarget.value);
                        void patch({ safeAreaX: value, safeAreaY: value });
                      }}
                    />
                  </label>
                </Section>
              </>
            ) : null}

            {tab === 'branding' ? (
              <>
                <p className="os-auto-note">
                  Logos, photos and sponsors come straight from your tournament, team and player
                  settings. Change them there and the broadcast updates by itself — nothing to
                  upload here.
                </p>

                <Section
                  title="Tournament logo"
                  actions={
                    <a
                      className="os-btn os-btn--sm"
                      href={`/dashboard/tournaments/${tournamentId}#branding`}
                    >
                      Tournament settings
                    </a>
                  }
                >
                  <div className="os-status">
                    <span className={branding.tournamentLogo ? 'os-check is-ok' : 'os-check'} />
                    {branding.tournamentLogo
                      ? 'Logo set — shown on the scorebar and every card.'
                      : 'No logo yet — the tournament initials are shown.'}
                  </div>
                </Section>

                <Section
                  title={`Sponsors (${branding.sponsors.length})`}
                  hint="Rotate every 8 seconds on the scorebar and card footers."
                  actions={
                    <a
                      className="os-btn os-btn--sm"
                      href={`/dashboard/tournaments/${tournamentId}#details`}
                    >
                      Edit sponsors
                    </a>
                  }
                >
                  {branding.sponsors.length ? (
                    <ul className="os-list">
                      {branding.sponsors.map((sponsor, index) => (
                        <li key={`${sponsor.name}-${index}`}>
                          <span className={sponsor.hasLogo ? 'os-check is-ok' : 'os-check'} />
                          <span className="os-list__main">
                            <strong>{sponsor.name}</strong>
                            <small>{sponsor.hasLogo ? 'Logo' : 'No logo — name is shown'}</small>
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="os-muted">No sponsors in the tournament settings yet.</p>
                  )}
                  {configuration.sponsors.length ? (
                    <div className="os-legacy">
                      <p className="os-muted">Also added only to this overlay earlier:</p>
                      <ul className="os-list">
                        {configuration.sponsors.map((sponsor, index) => (
                          <li key={`${sponsor.fileId ?? 'text'}-${index}`}>
                            <span className="os-list__main">
                              <strong>{sponsor.name || `Sponsor ${index + 1}`}</strong>
                            </span>
                            <button
                              className="os-btn os-btn--sm os-btn--ghost"
                              onClick={() =>
                                void patch(
                                  {
                                    sponsors: configuration.sponsors.filter((_, i) => i !== index),
                                  },
                                  'Sponsor removed.',
                                )
                              }
                            >
                              Remove
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </Section>

                <Section title="Team logos">
                  <ul className="os-list">
                    {teams.map((team) => (
                      <li key={team.id}>
                        <span className={team.hasLogo ? 'os-check is-ok' : 'os-check'} />
                        <span className="os-list__main">
                          <strong>{team.name}</strong>
                          <small>
                            {team.hasLogo ? 'Logo set' : 'No logo — short name is shown'}
                          </small>
                        </span>
                        <a
                          className="os-btn os-btn--sm os-btn--ghost"
                          href={`/dashboard/tournaments/${tournamentId}/teams/${team.id}`}
                        >
                          Team settings
                        </a>
                      </li>
                    ))}
                  </ul>
                </Section>

                <Section
                  title="Player photos"
                  hint={
                    football
                      ? 'Shown on the player card, goal and substitution graphics.'
                      : 'Shown on batter, bowler, player card and wicket graphics.'
                  }
                >
                  <ul className="os-list">
                    {teams.map((team) => {
                      const withPhoto = team.players.filter((player) => player.hasPhoto).length;
                      return (
                        <li key={team.id}>
                          <span
                            className={
                              team.players.length && withPhoto === team.players.length
                                ? 'os-check is-ok'
                                : 'os-check'
                            }
                          />
                          <span className="os-list__main">
                            <strong>{team.name}</strong>
                            <small>
                              {withPhoto} of {team.players.length} players have a photo
                              {withPhoto < team.players.length
                                ? ' — initials shown for the rest'
                                : ''}
                            </small>
                          </span>
                          <a
                            className="os-btn os-btn--sm os-btn--ghost"
                            href={`/dashboard/tournaments/${tournamentId}/teams/${team.id}`}
                          >
                            Squad
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                </Section>
              </>
            ) : null}

            {tab === 'sources' ? (
              <>
                <Section
                  title="Main link (recommended)"
                  hint="Add just this one Browser Source in OBS. Everything you switch on in the On air tab appears through it."
                >
                  {secretBaseUrl ? (
                    <div className="os-url os-url--main">
                      <code>{`${secretBaseUrl}/broadcast`}</code>
                      <button
                        className="os-btn os-btn--primary os-btn--sm"
                        onClick={() => copy(`${secretBaseUrl}/broadcast`, 'Main link')}
                      >
                        Copy
                      </button>
                    </div>
                  ) : (
                    <p className="os-muted">
                      The private link is shown only once, when it is created. Create a new link to
                      copy it again — old links in OBS will stop working.
                    </p>
                  )}
                  <div className="os-row os-row--wrap">
                    <button
                      className="os-btn os-btn--sm"
                      disabled={busy}
                      onClick={() => void issue(true)}
                    >
                      Create new link
                    </button>
                    <button
                      className="os-btn os-btn--sm os-btn--ghost"
                      disabled={busy}
                      onClick={() =>
                        void action(
                          () =>
                            apiRequest(apiUrl, path, {
                              method: 'PATCH',
                              body: JSON.stringify({ enabled: !overlay.enabled }),
                            }),
                          overlay.enabled
                            ? 'Overlay paused — OBS shows nothing.'
                            : 'Overlay resumed.',
                        )
                      }
                    >
                      {overlay.enabled ? 'Pause link' : 'Resume link'}
                    </button>
                    <span className="os-muted">
                      Link ending <code>{overlay.tokenHint}</code>
                    </span>
                  </div>
                </Section>

                {secretBaseUrl ? (
                  <Section
                    title="Separate sources (advanced)"
                    hint="For producers who switch each graphic as its own OBS source."
                  >
                    <ul className="os-list">
                      {overlayKinds
                        .filter((kind) => kind !== 'broadcast')
                        .map((kind) => (
                          <li key={kind}>
                            <span className="os-list__main">
                              <strong>{sourceLabels[kind]}</strong>
                              <small>/{kind}</small>
                            </span>
                            <button
                              className="os-btn os-btn--sm os-btn--ghost"
                              onClick={() => copy(`${secretBaseUrl}/${kind}`, sourceLabels[kind])}
                            >
                              Copy
                            </button>
                          </li>
                        ))}
                    </ul>
                  </Section>
                ) : null}

                <Section title="Add to OBS in 4 steps">
                  <ol className="os-steps">
                    <li>
                      In OBS, click <b>+</b> under Sources and choose <b>Browser</b>.
                    </li>
                    <li>Paste the main link into URL. Keep it private.</li>
                    <li>
                      Set Width <b>1920</b> and Height <b>1080</b> (or your canvas size). Leave
                      Custom CSS empty.
                    </li>
                    <li>Put the source above your camera. Score a ball in the scorer to check.</li>
                  </ol>
                </Section>
              </>
            ) : null}
          </div>
        </div>
      )}
    </OrganizerDashboardShell>
  );
}
