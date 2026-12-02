'use client';

import {
  defaultOverlayConfig,
  overlayKinds,
  type OverlayConfig,
  type OverlayKind,
} from '@playsync/overlay-sdk';
import {
  Badge,
  Breadcrumb,
  Button,
  Card,
  FileUpload,
  Input,
  OrganizerDashboardShell,
  Select,
  Skeleton,
} from '@playsync/ui';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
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

const labels: Record<OverlayKind, string> = {
  scorebar: 'Scorebar',
  batters: 'Batters',
  bowler: 'Bowler',
  'last-over': 'Last over',
  'full-scorecard': 'Full scorecard',
  'playing-xi': 'Playing XI',
  'points-table': 'Points table',
  'match-result': 'Match result',
  sponsor: 'Sponsor',
  'event-animation': 'Event animation',
};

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
  const [kind, setKind] = useState<OverlayKind>('scorebar');
  const [overlay, setOverlay] = useState<OverlayRecord | null>();
  const [secretBaseUrl, setSecretBaseUrl] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const iframe = useRef<HTMLIFrameElement>(null);

  const path = useMemo(() => {
    if (!user?.activeOrganizationId || !matchId) return '';
    return `/organizations/${user.activeOrganizationId}/tournaments/${tournamentId}/matches/${matchId}/overlay`;
  }, [matchId, tournamentId, user?.activeOrganizationId]);

  const loadOverlay = useCallback(async () => {
    if (!path) return;
    const response = await apiRequest<{ overlay: OverlayRecord | null }>(apiUrl, path);
    setOverlay(response.overlay);
    const remembered = sessionStorage.getItem(`playsync-overlay-url:${matchId}`) ?? '';
    setSecretBaseUrl(remembered);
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
        const requestedMatchId = new URLSearchParams(window.location.search).get('matchId');
        setMatchId(
          response.items.some((match) => match.id === requestedMatchId)
            ? (requestedMatchId ?? '')
            : (response.items[0]?.id ?? ''),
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

  async function action(work: () => Promise<unknown>, success: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await work();
      setNotice(success);
      await loadOverlay();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The action failed.');
    } finally {
      setBusy(false);
    }
  }

  async function issue(rotation = false) {
    await action(
      async () => {
        const response = await apiRequest<OverlayRecord>(
          apiUrl,
          `${path}/${rotation ? 'rotate' : 'issue'}`,
          {
            method: 'POST',
            body: '{}',
          },
        );
        if (!response.baseUrl) throw new Error('The secure URL was not returned.');
        sessionStorage.setItem(`playsync-overlay-url:${matchId}`, response.baseUrl);
        setSecretBaseUrl(response.baseUrl);
        setOverlay(response);
      },
      rotation
        ? 'Token rotated. Existing OBS links were disconnected.'
        : 'Secure overlay URL issued.',
    );
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const expiresAt = data.get('expiresAt');
    await action(
      () =>
        apiRequest(apiUrl, path, {
          method: 'PATCH',
          body: JSON.stringify({
            expiresAt:
              typeof expiresAt === 'string' && expiresAt ? new Date(expiresAt).toISOString() : null,
            configuration: {
              theme: data.get('theme'),
              position: data.get('position'),
              horizontal: data.get('horizontal'),
              scale: Number(data.get('scale')),
              fontScale: Number(data.get('fontScale')),
              safeAreaX: Number(data.get('safeAreaX')),
              safeAreaY: Number(data.get('safeAreaY')),
              homeColor: data.get('homeColor'),
              awayColor: data.get('awayColor'),
              accentColor: data.get('accentColor'),
            },
          }),
        }),
      'Overlay presentation saved.',
    );
  }

  async function sponsor(file?: File) {
    if (!file) return;
    const data = new FormData();
    data.set('file', file);
    await action(
      () => apiRequest(apiUrl, `${path}/sponsor`, { method: 'POST', body: data }),
      'Sponsor logo uploaded to local storage.',
    );
  }

  const sourceUrl = secretBaseUrl ? `${secretBaseUrl}/${kind}` : '';
  const selectedMatch = matches.find((match) => match.id === matchId);
  const configuration = overlay?.configuration ?? defaultOverlayConfig;
  if (!user && !error) {
    return (
      <OrganizerDashboardShell>
        <Skeleton lines={10} />
      </OrganizerDashboardShell>
    );
  }

  return (
    <OrganizerDashboardShell>
      <Breadcrumb
        items={[
          { label: 'Workspace', href: '/dashboard' },
          { label: 'Tournaments', href: '/dashboard/tournaments' },
          { label: 'Tournament', href: `/dashboard/tournaments/${tournamentId}` },
          { label: 'Overlay studio' },
        ]}
      />
      <div className="dashboard-intro">
        <div>
          <Badge tone="live">OBS STUDIO</Badge>
          <h2>Broadcast overlay studio</h2>
          <p>
            Issue a read-only URL, configure its presentation, then add it to OBS Browser Source.
          </p>
        </div>
      </div>
      {error ? (
        <p className="form-notice form-notice--error" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="form-notice form-notice--success" role="status">
          {notice}
        </p>
      ) : null}

      <div className="overlay-studio-grid">
        <div className="overlay-studio-controls">
          <Card title="Source">
            <Select
              label="Match"
              value={matchId}
              onChange={(event) => setMatchId(event.target.value)}
              options={matches.map((match) => ({
                value: match.id,
                label: `${match.code} — ${match.participants.map((item) => item.team?.shortName ?? item.team?.name ?? 'TBC').join(' vs ')}`,
              }))}
            />
            <Select
              label="Overlay"
              value={kind}
              onChange={(event) => setKind(event.target.value as OverlayKind)}
              options={overlayKinds.map((value) => ({ value, label: labels[value] }))}
            />
            <div className="component-row">
              {!overlay ? (
                <Button disabled={busy || !matchId} onClick={() => void issue(false)}>
                  Issue secure URL
                </Button>
              ) : (
                <>
                  <Button
                    variant={overlay.enabled ? 'outline' : 'primary'}
                    disabled={busy}
                    onClick={() =>
                      void action(
                        () =>
                          apiRequest(apiUrl, path, {
                            method: 'PATCH',
                            body: JSON.stringify({ enabled: !overlay.enabled }),
                          }),
                        overlay.enabled ? 'Overlay disabled.' : 'Overlay enabled.',
                      )
                    }
                  >
                    {overlay.enabled ? 'Disable' : 'Enable'}
                  </Button>
                  <Button variant="outline" disabled={busy} onClick={() => void issue(true)}>
                    Rotate token
                  </Button>
                </>
              )}
            </div>
            {overlay ? (
              <p className="overlay-token-status">
                <Badge tone={overlay.enabled ? 'live' : 'neutral'}>
                  {overlay.enabled ? 'ENABLED' : 'DISABLED'}
                </Badge>
                Token ending <code>{overlay.tokenHint}</code>
              </p>
            ) : null}
            {sourceUrl ? (
              <div className="overlay-url">
                <code>{sourceUrl}</code>
                <Button
                  variant="outline"
                  onClick={() =>
                    void navigator.clipboard
                      .writeText(sourceUrl)
                      .then(() => setNotice('Overlay URL copied.'))
                  }
                >
                  Copy URL
                </Button>
              </div>
            ) : overlay ? (
              <p className="form-notice">
                For security, the token is shown only when issued or rotated. Rotate it to obtain a
                fresh URL on this browser.
              </p>
            ) : null}
          </Card>

          {overlay ? (
            <Card title="Theme and placement">
              <form className="overlay-config-form" onSubmit={(event) => void save(event)}>
                <Select
                  name="theme"
                  label="Theme"
                  defaultValue={configuration.theme}
                  options={[
                    { value: 'midnight', label: 'Midnight' },
                    { value: 'light', label: 'Light' },
                    { value: 'broadcast', label: 'Broadcast' },
                  ]}
                />
                <Select
                  name="position"
                  label="Vertical position"
                  defaultValue={configuration.position}
                  options={[
                    { value: 'bottom', label: 'Bottom' },
                    { value: 'top', label: 'Top' },
                  ]}
                />
                <Select
                  name="horizontal"
                  label="Horizontal position"
                  defaultValue={configuration.horizontal}
                  options={[
                    { value: 'left', label: 'Left' },
                    { value: 'center', label: 'Center' },
                    { value: 'right', label: 'Right' },
                  ]}
                />
                <Input
                  name="scale"
                  label="Scale (0.5–2)"
                  type="number"
                  min="0.5"
                  max="2"
                  step="0.05"
                  defaultValue={configuration.scale}
                />
                <Input
                  name="fontScale"
                  label="Font scale"
                  type="number"
                  min="0.75"
                  max="1.75"
                  step="0.05"
                  defaultValue={configuration.fontScale}
                />
                <Input
                  name="safeAreaX"
                  label="Horizontal safe area (vw)"
                  type="number"
                  min="0"
                  max="20"
                  defaultValue={configuration.safeAreaX}
                />
                <Input
                  name="safeAreaY"
                  label="Vertical safe area (vh)"
                  type="number"
                  min="0"
                  max="20"
                  defaultValue={configuration.safeAreaY}
                />
                <Input
                  name="homeColor"
                  label="Home team color"
                  type="color"
                  defaultValue={configuration.homeColor}
                />
                <Input
                  name="awayColor"
                  label="Away team color"
                  type="color"
                  defaultValue={configuration.awayColor}
                />
                <Input
                  name="accentColor"
                  label="Accent color"
                  type="color"
                  defaultValue={configuration.accentColor}
                />
                <Input
                  name="expiresAt"
                  label="Optional expiry"
                  type="datetime-local"
                  defaultValue={overlay.expiresAt ? overlay.expiresAt.slice(0, 16) : ''}
                />
                <Button type="submit" disabled={busy}>
                  Save presentation
                </Button>
              </form>
              <FileUpload
                label="Sponsor logo"
                accept="image/png,image/jpeg,image/webp"
                onChange={(event) => void sponsor(event.target.files?.[0])}
              />
            </Card>
          ) : null}
        </div>

        <div className="overlay-studio-preview">
          <Card
            title="Preview"
            description={selectedMatch?.name ?? selectedMatch?.code ?? 'Select a match'}
          >
            <div className="overlay-preview-frame">
              {sourceUrl ? (
                <iframe
                  ref={iframe}
                  src={`${sourceUrl}?preview=1`}
                  title={`${labels[kind]} preview`}
                />
              ) : (
                <div className="overlay-preview-empty">
                  Issue or rotate a token to preview the live source.
                </div>
              )}
            </div>
            {kind === 'event-animation' && sourceUrl ? (
              <div className="component-row">
                {['FOUR', 'SIX', 'WICKET', 'MATCH_RESULT'].map((eventType) => (
                  <Button
                    key={eventType}
                    variant="outline"
                    onClick={() =>
                      iframe.current?.contentWindow?.postMessage(
                        { type: 'playsync.overlay.preview', eventType },
                        overlayUrl,
                      )
                    }
                  >
                    Preview {eventType.replace('_', ' ')}
                  </Button>
                ))}
              </div>
            ) : null}
          </Card>
          <Card title="OBS Browser Source setup">
            <ol className="obs-steps">
              <li>
                In OBS Studio, add a <strong>Browser</strong> source to the scene.
              </li>
              <li>Paste the copied secure URL. Do not share it publicly.</li>
              <li>
                Set width and height to your canvas: 1920×1080, 1280×720, 1080×1920, or 1080×1080.
              </li>
              <li>Leave custom CSS empty. The page is already transparent and hides scrollbars.</li>
              <li>
                Enable “Shutdown source when not visible” only if you want the socket disconnected
                between scenes.
              </li>
              <li>
                Score a delivery in the scorer PWA and confirm the graphic updates without
                refreshing.
              </li>
            </ol>
          </Card>
        </div>
      </div>
    </OrganizerDashboardShell>
  );
}
