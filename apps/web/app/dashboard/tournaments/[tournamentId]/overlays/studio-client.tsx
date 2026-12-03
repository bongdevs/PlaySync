'use client';

import {
  defaultOverlayConfig,
  onAirGraphics,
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

const graphicInfo: Record<
  OnAirGraphic,
  { label: string; hint: string; group: 'live' | 'full' | 'info' }
> = {
  batters: { label: 'Batters', hint: 'Both batters with photos', group: 'live' },
  bowler: { label: 'Bowler', hint: 'Figures and this over', group: 'live' },
  'last-over': { label: 'This over', hint: 'Ball by ball', group: 'live' },
  partnership: { label: 'Partnership', hint: 'Current stand', group: 'live' },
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

const sourceLabels: Record<OverlayKind, string> = {
  broadcast: 'All-in-one broadcast',
  scorebar: 'Scorebar',
  batters: 'Batters',
  bowler: 'Bowler',
  'last-over': 'This over',
  partnership: 'Partnership',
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

function UploadButton({
  label,
  onFile,
  disabled,
  done,
}: {
  label: string;
  onFile: (file: File) => void;
  disabled?: boolean;
  done?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        className={done ? 'os-btn os-btn--sm os-btn--done' : 'os-btn os-btn--sm'}
        disabled={disabled}
        onClick={() => input.current?.click()}
      >
        {done ? '✓ ' : ''}
        {label}
      </button>
      <input
        ref={input}
        type="file"
        hidden
        accept="image/png,image/jpeg,image/webp"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) onFile(file);
        }}
      />
    </>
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
  const [secretBaseUrl, setSecretBaseUrl] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>('control');
  const [previewKind, setPreviewKind] = useState<OverlayKind>('broadcast');
  const [sponsorName, setSponsorName] = useState('');
  const [photoTeam, setPhotoTeam] = useState('');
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
    const response = await apiRequest<{ overlay: OverlayRecord | null; teams?: StudioTeam[] }>(
      apiUrl,
      path,
    );
    setOverlay(response.overlay);
    setTeams(response.teams ?? []);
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

  async function upload(url: string, file: File, success: string) {
    const data = new FormData();
    data.set('file', file);
    await action(() => apiRequest(apiUrl, url, { method: 'POST', body: data }), success);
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
  const players = teams.flatMap((team) => team.players.map((player) => ({ ...player, team })));
  const photoTeamEntry = teams.find((team) => team.id === photoTeam) ?? teams[0];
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
            own as the scorer records each ball.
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
                    <i /> ON AIR: {graphicInfo[onAir].label}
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
              {['FOUR', 'SIX', 'WICKET', 'FIFTY', 'HUNDRED', 'MATCH_RESULT'].map((eventType) => (
                <button
                  key={eventType}
                  type="button"
                  className="os-chip"
                  disabled={previewOnly ? !previewSrc : busy}
                  onClick={() => playAnimation(eventType)}
                >
                  {eventType === 'MATCH_RESULT' ? 'Result' : eventType.toLowerCase()}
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
                  ['branding', 'Logos & photos'],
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
                          .filter((graphic) => graphicInfo[graphic].group === group)
                          .map((graphic) => (
                            <button
                              key={graphic}
                              type="button"
                              className={onAir === graphic ? 'os-cue is-on' : 'os-cue'}
                              onClick={() =>
                                void patch({ activeGraphic: onAir === graphic ? null : graphic })
                              }
                            >
                              <strong>{graphicInfo[graphic].label}</strong>
                              <small>
                                {onAir === graphic
                                  ? 'On air — click to hide'
                                  : graphicInfo[graphic].hint}
                              </small>
                            </button>
                          ))}
                      </div>
                    </div>
                  ))}
                </Section>

                <Section title="Always on">
                  <Toggle
                    label="Scorebar"
                    hint="The score strip at the bottom. Hidden while a full-screen graphic is on."
                    checked={configuration.showScorebar}
                    onChange={(value) => void patch({ showScorebar: value })}
                  />
                  <Toggle
                    label="Automatic animations"
                    hint="FOUR, SIX, WICKET, fifty and hundred play by themselves."
                    checked={configuration.autoEvents}
                    onChange={(value) => void patch({ autoEvents: value })}
                  />
                  <Toggle
                    label="Sponsor on scorebar"
                    hint="Sponsor logos rotate at the end of the scorebar."
                    checked={configuration.sponsorOnScorebar}
                    onChange={(value) => void patch({ sponsorOnScorebar: value })}
                  />
                </Section>

                <Section
                  title="Player card"
                  hint="Who the Player card shows. Empty = the batter on strike."
                >
                  <select
                    className="os-input"
                    value={configuration.spotlightPlayerId ?? ''}
                    onChange={(event) =>
                      void patch({ spotlightPlayerId: event.target.value || null })
                    }
                  >
                    <option value="">Batter on strike (automatic)</option>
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
                      Size <b>{Math.round(configuration.scale * 100)}%</b>
                    </span>
                    <input
                      type="range"
                      min="0.6"
                      max="1.5"
                      step="0.05"
                      defaultValue={configuration.scale}
                      key={`scale-${overlay.id}`}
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
                <Section
                  title="Tournament logo"
                  hint="Shown at the left of the scorebar and on every card. Transparent PNG looks best."
                >
                  <div className="os-asset">
                    <span>
                      {configuration.tournamentLogoFileId
                        ? 'Custom logo in use'
                        : 'Using the tournament logo from settings'}
                    </span>
                    <UploadButton
                      label={configuration.tournamentLogoFileId ? 'Replace' : 'Upload logo'}
                      done={Boolean(configuration.tournamentLogoFileId)}
                      disabled={busy}
                      onFile={(file) =>
                        void upload(
                          `${path}/assets/tournament-logo`,
                          file,
                          'Tournament logo uploaded.',
                        )
                      }
                    />
                    {configuration.tournamentLogoFileId ? (
                      <button
                        className="os-btn os-btn--sm os-btn--ghost"
                        onClick={() =>
                          void patch({ tournamentLogoFileId: null }, 'Custom logo removed.')
                        }
                      >
                        Remove
                      </button>
                    ) : null}
                  </div>
                </Section>

                <Section
                  title={`Sponsors (${configuration.sponsors.length}/8)`}
                  hint="Rotate every 8 seconds on the scorebar and on card footers."
                >
                  {configuration.sponsors.length ? (
                    <ul className="os-list">
                      {configuration.sponsors.map((sponsor, index) => (
                        <li key={`${sponsor.fileId ?? 'text'}-${index}`}>
                          <span className="os-list__main">
                            <strong>{sponsor.name || `Sponsor ${index + 1}`}</strong>
                            <small>{sponsor.fileId ? 'Logo' : 'Text only'}</small>
                          </span>
                          <button
                            className="os-btn os-btn--sm os-btn--ghost"
                            disabled={index === 0}
                            aria-label="Move up"
                            onClick={() => {
                              const next = [...configuration.sponsors];
                              [next[index - 1], next[index]] = [next[index]!, next[index - 1]!];
                              void patch({ sponsors: next });
                            }}
                          >
                            ↑
                          </button>
                          <button
                            className="os-btn os-btn--sm os-btn--ghost"
                            onClick={() =>
                              void patch(
                                { sponsors: configuration.sponsors.filter((_, i) => i !== index) },
                                'Sponsor removed.',
                              )
                            }
                          >
                            Remove
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="os-muted">No sponsors yet.</p>
                  )}
                  {configuration.sponsors.length < 8 ? (
                    <div className="os-add">
                      <input
                        className="os-input"
                        placeholder="Sponsor name"
                        maxLength={60}
                        value={sponsorName}
                        onChange={(event) => setSponsorName(event.target.value)}
                      />
                      <UploadButton
                        label="Upload logo"
                        disabled={busy}
                        onFile={(file) =>
                          void upload(
                            `${path}/assets/sponsor?name=${encodeURIComponent(sponsorName.trim())}`,
                            file,
                            'Sponsor added.',
                          ).then(() => setSponsorName(''))
                        }
                      />
                      <button
                        className="os-btn os-btn--sm os-btn--ghost"
                        disabled={!sponsorName.trim() || busy}
                        onClick={() =>
                          void patch(
                            {
                              sponsors: [
                                ...configuration.sponsors,
                                { name: sponsorName.trim(), fileId: null },
                              ],
                            },
                            'Sponsor added.',
                          ).then(() => setSponsorName(''))
                        }
                      >
                        Add as text
                      </button>
                    </div>
                  ) : null}
                </Section>

                <Section
                  title="Team logos"
                  hint="Used on the scorebar, cards and the points table."
                >
                  <ul className="os-list">
                    {teams.map((team) => (
                      <li key={team.id}>
                        <span className="os-dot" style={{ background: team.color ?? '#94a3b8' }} />
                        <span className="os-list__main">
                          <strong>{team.name}</strong>
                          <small>
                            {team.hasLogo ? 'Logo uploaded' : 'No logo — short name is shown'}
                          </small>
                        </span>
                        <UploadButton
                          label={team.hasLogo ? 'Replace' : 'Upload'}
                          done={team.hasLogo}
                          disabled={busy || !orgId}
                          onFile={(file) =>
                            void upload(
                              `/organizations/${orgId}/teams/${team.id}/logo`,
                              file,
                              `${team.name} logo uploaded.`,
                            )
                          }
                        />
                      </li>
                    ))}
                  </ul>
                </Section>

                <Section
                  title="Player photos"
                  hint="Head-and-shoulders photos appear on batter, bowler, player and wicket graphics."
                  actions={
                    teams.length > 1 ? (
                      <div className="os-seg">
                        {teams.map((team) => (
                          <button
                            key={team.id}
                            type="button"
                            className={photoTeamEntry?.id === team.id ? 'is-on' : ''}
                            onClick={() => setPhotoTeam(team.id)}
                          >
                            {team.shortName ?? team.name}
                          </button>
                        ))}
                      </div>
                    ) : null
                  }
                >
                  <p className="os-muted">
                    {players.filter((player) => player.hasPhoto).length} of {players.length} players
                    have a photo.
                  </p>
                  <ul className="os-list os-list--scroll">
                    {(photoTeamEntry?.players ?? []).map((player) => (
                      <li key={player.id}>
                        <span className="os-jersey">{player.jerseyNumber ?? '–'}</span>
                        <span className="os-list__main">
                          <strong>
                            {player.name}
                            {player.captain ? ' (C)' : ''}
                          </strong>
                          <small>
                            {player.hasPhoto ? 'Photo uploaded' : 'No photo — initials shown'}
                          </small>
                        </span>
                        <UploadButton
                          label={player.hasPhoto ? 'Replace' : 'Upload'}
                          done={player.hasPhoto}
                          disabled={busy || !orgId}
                          onFile={(file) =>
                            void upload(
                              `/organizations/${orgId}/players/${player.id}/photo`,
                              file,
                              `Photo for ${player.name} uploaded.`,
                            )
                          }
                        />
                      </li>
                    ))}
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
