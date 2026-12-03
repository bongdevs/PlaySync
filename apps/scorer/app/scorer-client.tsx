'use client';

import { AlertDialog, Badge, Button, Card, ScorerShell } from '@playsync/ui';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { rebuild, project } from '@playsync/cricket-engine';
import { apiRequest } from './api-client';
import { FootballScorer } from './football-scorer';
import { MatchPicker } from './match-picker';
import { loadOfflineSnapshot, saveOfflineSnapshot } from './offline-queue';
import { useOfflineScoring } from './use-offline-scoring';
import type { ScorerSelection } from './scorer-selection';

type Event = { sequence: number; eventType: string; payload: Record<string, unknown> };
type MatchParticipant = {
  side: 'HOME' | 'AWAY';
  teamId: string;
  team: { id: string; name: string; shortName: string };
};
type MatchRecord = { id: string; participants: MatchParticipant[] };
type RosterEntry = {
  teamId: string;
  player: { id: string; displayName: string; playingRoles: string[] };
};
type PageResult<T> = { items: T[] };
type View = {
  status?: string;
  inningsNumber?: number;
  inningsEnded?: boolean;
  legalBalls?: number;
  batters?: Record<string, { out: boolean }>;
  score: number;
  wickets: number;
  overs: string;
  striker?: string;
  nonStriker?: string;
  currentBowler?: string;
  runRate: number;
  target?: number;
  requiredRunRate?: number;
  lastOver: string[];
  partnership?: { runs: number; balls: number };
};
const KEY = 'playsync.scorer.session';

function CricketScorerClient({
  apiUrl,
  selection,
}: {
  apiUrl: string;
  selection?: ScorerSelection | undefined;
}) {
  const [matchId, setMatchId] = useState('');
  const [organizationId, setOrganizationId] = useState('');
  const [tournamentId, setTournamentId] = useState('');
  const [events, setEvents] = useState<Event[]>([]);
  const [view, setView] = useState<View>({
    score: 0,
    wickets: 0,
    overs: '0.0',
    runRate: 0,
    lastOver: [],
  });
  const [status, setStatus] = useState('Select a match to begin.');
  const [busy, setBusy] = useState(false);
  const [baselineReady, setBaselineReady] = useState(false);
  const [dialog, setDialog] = useState<'wicket' | 'extra' | 'endInnings' | null>(null);
  const [nextBatter, setNextBatter] = useState('');
  const [nextBowler, setNextBowler] = useState('');
  const [match, setMatch] = useState<MatchRecord | null>(null);
  const [roster, setRoster] = useState<RosterEntry[]>([]);
  const [battingSide, setBattingSide] = useState<'HOME' | 'AWAY'>('HOME');
  const [striker, setStriker] = useState('');
  const [nonStriker, setNonStriker] = useState('');
  const [bowler, setBowler] = useState('');
  const path = useMemo(
    () => `/organizations/${organizationId}/tournaments/${tournamentId}/matches/${matchId}/events`,
    [organizationId, tournamentId, matchId],
  );
  const matchKey = useMemo(
    () =>
      matchId && organizationId && tournamentId
        ? `cricket:${organizationId}:${tournamentId}:${matchId}`
        : '',
    [matchId, organizationId, tournamentId],
  );
  const loadEvents = useCallback(async () => {
    if (!matchId || !organizationId || !tournamentId) return;
    setBusy(true);
    setBaselineReady(false);
    try {
      const [loaded, matches, rosterPage] = await Promise.all([
        apiRequest<Event[]>(apiUrl, path),
        apiRequest<PageResult<MatchRecord>>(
          apiUrl,
          `/organizations/${organizationId}/tournaments/${tournamentId}/matches?pageSize=100`,
        ),
        apiRequest<PageResult<RosterEntry>>(
          apiUrl,
          `/organizations/${organizationId}/tournaments/${tournamentId}/roster?pageSize=100`,
        ),
      ]);
      setEvents(loaded);
      setMatch(matches.items.find((entry) => entry.id === matchId) ?? null);
      setRoster(rosterPage.items);
      await saveOfflineSnapshot(matchKey, loaded);
      setBaselineReady(true);
      setStatus('Server-confirmed state loaded.');
      return loaded.at(-1)?.sequence ?? 0;
    } catch (error) {
      const cached = await loadOfflineSnapshot<Event[]>(matchKey);
      if (cached) {
        setEvents(cached);
        setBaselineReady(true);
        setStatus('Offline. Showing the last server-confirmed state from this device.');
        return cached.at(-1)?.sequence ?? 0;
      } else {
        setStatus(error instanceof Error ? error.message : 'Could not load match events.');
      }
    } finally {
      setBusy(false);
    }
  }, [apiUrl, matchId, matchKey, organizationId, path, tournamentId]);
  const onAccepted = useCallback((saved: Event) => {
    setEvents((current) =>
      current.some((event) => event.sequence === saved.sequence) ? current : [...current, saved],
    );
  }, []);
  const offline = useOfflineScoring<Event>({
    apiUrl,
    path,
    matchKey,
    serverVersion: events.at(-1)?.sequence ?? 0,
    enabled: Boolean(matchKey && baselineReady),
    onAccepted,
    onStatus: setStatus,
    reloadServer: loadEvents,
  });
  const displayEvents = useMemo<Event[]>(
    () => [
      ...events,
      ...offline.pending.map((command) => ({
        sequence: command.expectedVersion + 1,
        eventType: command.eventType,
        payload: command.payload,
      })),
    ],
    [events, offline.pending],
  );
  useEffect(() => {
    if (selection) {
      setMatchId(selection.matchId);
      setOrganizationId(selection.organizationId);
      setTournamentId(selection.tournamentId);
      localStorage.setItem(KEY, JSON.stringify(selection));
      return;
    }
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || '{}') as Record<string, string>;
      setMatchId(saved.matchId || '');
      setOrganizationId(saved.organizationId || '');
      setTournamentId(saved.tournamentId || '');
    } catch {
      /* ignore corrupt refresh state */
    }
  }, [selection]);
  useEffect(() => {
    if (matchId && organizationId && tournamentId) void loadEvents();
  }, [loadEvents, matchId, organizationId, tournamentId]);
  useEffect(() => {
    try {
      const state = rebuild(
        displayEvents.map((event) => ({
          sequence: event.sequence,
          id: `server-${event.sequence}`,
          commandId: `server-command-${event.sequence}`,
          type: event.eventType as never,
          version: 1,
          payload: event.payload,
          occurredAt: new Date().toISOString(),
        })),
        { overs: 20 },
      );
      setView(project(state) as View);
    } catch {
      /* incomplete pre-match stream */
    }
  }, [displayEvents]);
  async function submit(payload: Record<string, unknown>, eventType = 'RECORD_DELIVERY') {
    if (busy || offline.syncing || !matchId) return;
    await offline.queue({ eventType, payload });
  }
  function undo() {
    const previous = displayEvents.at(-1);
    if (!previous) return setStatus('Nothing to undo.');
    void submit({ targetSequence: previous.sequence }, 'REVERSE_EVENT');
  }
  function chooseMatch() {
    localStorage.setItem(KEY, JSON.stringify({ matchId, organizationId, tournamentId }));
    void loadEvents();
  }
  const activeInnings = [...displayEvents]
    .reverse()
    .find((event) => event.eventType === 'START_INNINGS');
  const firstInnings = displayEvents.find((event) => event.eventType === 'START_INNINGS');
  // Setup steps belong to the innings in progress, so a second innings asks for them again.
  const inningsEvents = activeInnings
    ? displayEvents.filter((event) => event.sequence > activeInnings.sequence)
    : [];
  const firstInningsOver = Boolean(view.inningsEnded) && view.inningsNumber === 1;
  const secondInningsSide: 'HOME' | 'AWAY' =
    firstInnings?.payload.batting === 'B' ? 'HOME' : 'AWAY';
  const effectiveBattingSide = firstInningsOver
    ? secondInningsSide
    : activeInnings
      ? activeInnings.payload.batting === 'B'
        ? 'AWAY'
        : 'HOME'
      : battingSide;
  const battingTeamId = match?.participants.find(
    (entry) => entry.side === effectiveBattingSide,
  )?.teamId;
  const bowlingSide = effectiveBattingSide === 'HOME' ? 'AWAY' : 'HOME';
  const bowlingTeamId = match?.participants.find((entry) => entry.side === bowlingSide)?.teamId;
  const battingPlayers = roster.filter((entry) => entry.teamId === battingTeamId);
  const bowlingPlayers = roster.filter((entry) => entry.teamId === bowlingTeamId);
  const hasEvent = (eventType: string) =>
    displayEvents.some((event) => event.eventType === eventType);
  const matchStarted = hasEvent('START_MATCH');
  const inningsStarted = hasEvent('START_INNINGS');
  const battersSelected = inningsEvents.some(
    (event) => event.eventType === 'SELECT_OPENING_BATTERS',
  );
  const bowlerSelected = inningsEvents.some((event) => event.eventType === 'SELECT_BOWLER');
  const matchFinished = view.status === 'COMPLETED' || view.status === 'ABANDONED';
  const inningsLive = inningsStarted && !view.inningsEnded && !matchFinished;
  const canStartInnings = matchStarted && !matchFinished && (!inningsStarted || firstInningsOver);
  const canCompleteMatch =
    view.status === 'LIVE' && view.inningsNumber === 2 && Boolean(view.inningsEnded);
  const needsBatter = inningsLive && battersSelected && (!view.striker || !view.nonStriker);
  const lastBowlingEvent = [...inningsEvents]
    .reverse()
    .find((event) =>
      ['RECORD_DELIVERY', 'SELECT_BOWLER', 'CHANGE_BOWLER'].includes(event.eventType),
    );
  const legalBalls = view.legalBalls ?? 0;
  const needsBowler =
    inningsLive &&
    bowlerSelected &&
    legalBalls > 0 &&
    legalBalls % 6 === 0 &&
    lastBowlingEvent?.eventType === 'RECORD_DELIVERY';
  const deliveryReady =
    baselineReady &&
    inningsLive &&
    battersSelected &&
    bowlerSelected &&
    !needsBatter &&
    !needsBowler &&
    offline.leaseOwned;
  const incomingBatters = battingPlayers.filter((entry) => !view.batters?.[entry.player.id]);
  const nextOverBowlers = bowlingPlayers.filter((entry) => entry.player.id !== view.currentBowler);
  const workflowMessage = matchFinished
    ? 'The match is complete.'
    : !matchStarted
      ? 'Start the match.'
      : canCompleteMatch
        ? 'Both innings are over. Complete the match to publish the result.'
        : firstInningsOver
          ? 'The first innings is over. Start the second innings.'
          : !inningsStarted
            ? 'Choose the batting team and start the innings.'
            : !battersSelected
              ? 'Select two opening batters.'
              : !bowlerSelected
                ? 'Select the opening bowler.'
                : needsBatter
                  ? 'A wicket fell. Send in the next batter.'
                  : needsBowler
                    ? 'The over is complete. Choose the bowler for the next over.'
                    : 'Scoring controls are active.';
  const scoringKeysRef = useRef({ deliveryReady, busy, syncing: offline.syncing });
  scoringKeysRef.current = { deliveryReady, busy, syncing: offline.syncing };
  const submitRef = useRef(submit);
  submitRef.current = submit;
  const undoRef = useRef(undo);
  undoRef.current = undo;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return;
      const { deliveryReady: ready, busy: working, syncing } = scoringKeysRef.current;
      if (working || syncing || !ready) return;
      const key = event.key;
      if (/^[0-6]$/.test(key)) void submitRef.current({ runs: Number(key) });
      else if (key.toLowerCase() === 'w') setDialog('wicket');
      else if (key.toLowerCase() === 'u') undoRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const activeInningsSequence = activeInnings?.sequence;
  useEffect(() => {
    setStriker('');
    setNonStriker('');
    setBowler('');
  }, [activeInningsSequence, firstInningsOver]);
  return (
    <ScorerShell matchLabel={selection?.label || matchId || 'Cricket scorer'}>
      <section id="match" className="scorer-section">
        <Card
          title={selection ? 'Selected match' : 'Match setup'}
          description={
            selection
              ? 'Opened from the organizer dashboard. The authoritative event stream loads automatically.'
              : 'Use IDs from the organizer match URL, then load the server event stream.'
          }
        >
          {selection ? (
            <div className="scorer-selected-match">
              <strong>{selection.label || selection.matchId}</strong>
              <Button variant="outline" disabled={busy} onClick={() => void loadEvents()}>
                Reload match
              </Button>
            </div>
          ) : (
            <div className="scorer-setup">
              <input
                aria-label="Organization ID"
                placeholder="Organization ID"
                value={organizationId}
                onChange={(event) => setOrganizationId(event.target.value)}
              />
              <input
                aria-label="Tournament ID"
                placeholder="Tournament ID"
                value={tournamentId}
                onChange={(event) => setTournamentId(event.target.value)}
              />
              <input
                aria-label="Match ID"
                placeholder="Match ID"
                value={matchId}
                onChange={(event) => setMatchId(event.target.value)}
              />
              <Button onClick={chooseMatch}>Load match</Button>
            </div>
          )}
        </Card>
        <Card
          title="Match setup"
          description="Choose the innings and real roster players in order."
        >
          <div className="scorer-workflow-status" role="status">
            <Badge tone={deliveryReady ? 'success' : 'warning'}>
              {deliveryReady ? 'Ready to score' : 'Setup required'}
            </Badge>
            <strong>{workflowMessage}</strong>
          </div>
          <div className="scorer-player-grid">
            <label>
              <span>Batting team</span>
              <select
                value={effectiveBattingSide}
                disabled={inningsStarted}
                onChange={(event) => {
                  setBattingSide(event.target.value as 'HOME' | 'AWAY');
                  setStriker('');
                  setNonStriker('');
                  setBowler('');
                }}
              >
                {match?.participants.map((participant) => (
                  <option key={participant.side} value={participant.side}>
                    {participant.team.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Striker</span>
              <select value={striker} onChange={(event) => setStriker(event.target.value)}>
                <option value="">Select striker</option>
                {battingPlayers.map((entry) => (
                  <option key={entry.player.id} value={entry.player.id}>
                    {entry.player.displayName}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Non-striker</span>
              <select value={nonStriker} onChange={(event) => setNonStriker(event.target.value)}>
                <option value="">Select non-striker</option>
                {battingPlayers.map((entry) => (
                  <option
                    key={entry.player.id}
                    value={entry.player.id}
                    disabled={entry.player.id === striker}
                  >
                    {entry.player.displayName}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Opening bowler</span>
              <select value={bowler} onChange={(event) => setBowler(event.target.value)}>
                <option value="">Select bowler</option>
                {bowlingPlayers.map((entry) => (
                  <option key={entry.player.id} value={entry.player.id}>
                    {entry.player.displayName}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="scorer-dialog-actions">
            <Button
              disabled={!matchId || busy || matchStarted || !baselineReady}
              onClick={() => void submit({}, 'START_MATCH')}
            >
              Start match
            </Button>
            <Button
              disabled={!matchId || busy || !canStartInnings || !match}
              onClick={() =>
                void submit(
                  { batting: effectiveBattingSide === 'HOME' ? 'A' : 'B' },
                  'START_INNINGS',
                )
              }
            >
              {firstInningsOver ? 'Start second innings' : 'Start innings'}
            </Button>
            <Button
              disabled={
                !inningsStarted ||
                battersSelected ||
                !striker ||
                !nonStriker ||
                striker === nonStriker
              }
              onClick={() => void submit({ striker, nonStriker }, 'SELECT_OPENING_BATTERS')}
            >
              Select batters
            </Button>
            <Button
              disabled={!inningsLive || !battersSelected || bowlerSelected || !bowler}
              onClick={() => void submit({ bowler }, 'SELECT_BOWLER')}
            >
              Select bowler
            </Button>
          </div>
          {needsBatter || needsBowler ? (
            <div className="scorer-player-grid">
              {needsBatter ? (
                <label>
                  <span>Next batter</span>
                  <select
                    value={nextBatter}
                    onChange={(event) => setNextBatter(event.target.value)}
                  >
                    <option value="">Select next batter</option>
                    {incomingBatters.map((entry) => (
                      <option key={entry.player.id} value={entry.player.id}>
                        {entry.player.displayName}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              {needsBowler ? (
                <label>
                  <span>Next over bowler</span>
                  <select
                    value={nextBowler}
                    onChange={(event) => setNextBowler(event.target.value)}
                  >
                    <option value="">Select bowler</option>
                    {nextOverBowlers.map((entry) => (
                      <option key={entry.player.id} value={entry.player.id}>
                        {entry.player.displayName}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </div>
          ) : null}
          {needsBatter && !incomingBatters.length ? (
            <p className="scorer-hint">
              No batters are left in the squad. End the innings, or add players to the team.
            </p>
          ) : null}
          <div className="scorer-dialog-actions">
            {needsBatter ? (
              <Button
                disabled={busy || !nextBatter}
                onClick={() => {
                  void submit({ batter: nextBatter }, 'RESUME_BATTER');
                  setNextBatter('');
                }}
              >
                Send in batter
              </Button>
            ) : null}
            {needsBowler ? (
              <Button
                disabled={busy || !nextBowler}
                onClick={() => {
                  void submit({ bowler: nextBowler }, 'CHANGE_BOWLER');
                  setNextBowler('');
                }}
              >
                Start next over
              </Button>
            ) : null}
            <Button
              variant="outline"
              disabled={busy || !inningsLive}
              onClick={() => setDialog('endInnings')}
            >
              End innings
            </Button>
            <Button
              disabled={busy || !canCompleteMatch}
              onClick={() => void submit({}, 'COMPLETE_MATCH')}
            >
              Complete match
            </Button>
          </div>
        </Card>
      </section>
      <section id="score" className="scorer-section scorer-score-section">
        <section className="scorer-score-card" aria-label="Current score">
          <div>
            <span>SCORE</span>
            <strong>
              {view.score}/{view.wickets}
            </strong>
            <small>{view.target ? `Target ${view.target}` : 'Server projection'}</small>
          </div>
          <div>
            <span>OVERS</span>
            <strong>{view.overs}</strong>
            <small>CRR {view.runRate.toFixed(2)}</small>
          </div>
        </section>
        <section className="scorer-context">
          <div>
            <span>Batters</span>
            <strong>
              {roster.find((entry) => entry.player.id === view.striker)?.player.displayName ?? '—'}{' '}
              ·{' '}
              {roster.find((entry) => entry.player.id === view.nonStriker)?.player.displayName ??
                '—'}
            </strong>
          </div>
          <div>
            <span>Bowler</span>
            <strong>
              {roster.find((entry) => entry.player.id === view.currentBowler)?.player.displayName ??
                '—'}
            </strong>
          </div>
        </section>
        <Card title="Record delivery" description="Keyboard: 0–6 runs, W wicket, U undo.">
          <div className="scorer-action-grid">
            {[0, 1, 2, 3, 4, 5, 6].map((runs) => (
              <button
                className={`scorer-action ${runs === 4 ? 'scorer-action--four' : runs === 6 ? 'scorer-action--six' : ''}`}
                key={runs}
                type="button"
                disabled={busy || !deliveryReady}
                onClick={() => void submit({ runs })}
              >
                {runs}
              </button>
            ))}
            <button
              className="scorer-action scorer-action--extra"
              disabled={busy || !deliveryReady}
              onClick={() => setDialog('extra')}
            >
              EXTRAS
            </button>
            <button
              className="scorer-action scorer-action--wicket"
              disabled={busy || !deliveryReady}
              onClick={() => setDialog('wicket')}
            >
              WICKET
            </button>
          </div>
        </Card>
      </section>
      <section id="timeline" className="scorer-section">
        <Card title="Timeline" description="Latest synchronized and pending scoring events.">
          <ol className="scorer-timeline">
            {[...displayEvents]
              .reverse()
              .slice(0, 12)
              .map((event) => (
                <li key={`${event.sequence}-${event.eventType}`}>
                  <strong>{event.sequence}</strong>
                  <span>{event.eventType.replaceAll('_', ' ')}</span>
                </li>
              ))}
          </ol>
        </Card>
      </section>
      <section id="more" className="scorer-section">
        <Card
          title="Offline safety"
          description="Commands are written to this device before upload and replay in order after reconnect."
        >
          <div className="scorer-offline-status">
            <Badge tone={offline.leaseOwned ? 'success' : 'warning'}>
              {offline.leaseOwned ? 'Primary writable scorer' : 'Read-only secondary tab'}
            </Badge>
            <Badge
              tone={offline.hasConflict ? 'danger' : offline.pending.length ? 'warning' : 'success'}
            >
              {offline.hasConflict
                ? 'Conflict needs review'
                : `${offline.pending.length} pending command${offline.pending.length === 1 ? '' : 's'}`}
            </Badge>
          </div>
          <div className="scorer-dialog-actions">
            <Button
              variant="outline"
              disabled={!offline.pending.length || offline.syncing || offline.hasConflict}
              onClick={() => void offline.synchronize()}
            >
              Retry synchronization
            </Button>
            <Button
              variant="outline"
              disabled={!offline.pending.length}
              onClick={offline.exportRecovery}
            >
              Export recovery file
            </Button>
            {offline.hasConflict ? (
              <Button variant="outline" onClick={() => void offline.resolveConflict()}>
                Reload and rebase after review
              </Button>
            ) : null}
          </div>
        </Card>
        <div className="scorer-footer-actions">
          <p aria-live="polite">{status}</p>
          <Badge tone={busy || offline.syncing ? 'warning' : 'success'}>
            {busy || offline.syncing
              ? 'Synchronizing…'
              : `${events.length} synchronized · ${offline.pending.length} pending`}
          </Badge>
          <Button variant="outline" disabled={!events.length || busy} onClick={() => void undo()}>
            Undo
          </Button>
        </div>
      </section>
      <AlertDialog
        open={dialog === 'extra'}
        title="Record extra"
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
      >
        <div className="scorer-dialog-actions">
          <Button
            onClick={() => {
              setDialog(null);
              void submit({ wides: 1 });
            }}
          >
            Wide
          </Button>
          <Button
            onClick={() => {
              setDialog(null);
              void submit({ noBall: true });
            }}
          >
            No-ball
          </Button>
          <Button
            onClick={() => {
              setDialog(null);
              void submit({ byes: 1 });
            }}
          >
            Bye
          </Button>
          <Button
            onClick={() => {
              setDialog(null);
              void submit({ legByes: 1 });
            }}
          >
            Leg bye
          </Button>
          <Button variant="outline" onClick={() => setDialog(null)}>
            Cancel
          </Button>
        </div>
      </AlertDialog>
      <AlertDialog
        open={dialog === 'wicket'}
        title="Confirm wicket"
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
      >
        <p>This records a wicket on the current delivery.</p>
        <div className="scorer-dialog-actions">
          <Button
            onClick={() => {
              setDialog(null);
              void submit({ wicket: 'BOWLED' });
            }}
          >
            Bowled
          </Button>
          <Button
            onClick={() => {
              setDialog(null);
              void submit({ wicket: 'CAUGHT' });
            }}
          >
            Caught
          </Button>
          <Button
            onClick={() => {
              setDialog(null);
              void submit({ wicket: 'LBW' });
            }}
          >
            LBW
          </Button>
          <Button
            onClick={() => {
              setDialog(null);
              void submit({ wicket: 'STUMPED' });
            }}
          >
            Stumped
          </Button>
          <Button
            onClick={() => {
              setDialog(null);
              void submit({ wicket: 'RUN_OUT' });
            }}
          >
            Run out (striker)
          </Button>
          <Button variant="outline" onClick={() => setDialog(null)}>
            Cancel
          </Button>
        </div>
      </AlertDialog>
      <AlertDialog
        open={dialog === 'endInnings'}
        title="End this innings?"
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
      >
        <p>
          Use this when the batting side is all out or declares. The innings closes at {view.score}/
          {view.wickets} in {view.overs} overs. Undo reverses it.
        </p>
        <div className="scorer-dialog-actions">
          <Button
            onClick={() => {
              setDialog(null);
              void submit({}, 'END_INNINGS');
            }}
          >
            End innings
          </Button>
          <Button variant="outline" onClick={() => setDialog(null)}>
            Cancel
          </Button>
        </div>
      </AlertDialog>
    </ScorerShell>
  );
}

export function ScorerClient({ apiUrl, webUrl }: { apiUrl: string; webUrl: string }) {
  const [sport, setSport] = useState<'cricket' | 'football'>('cricket');
  const [selection, setSelection] = useState<ScorerSelection>();
  const [initialized, setInitialized] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requestedSport = params.get('sport') === 'football' ? 'football' : 'cricket';
    const organizationId = params.get('organizationId');
    const tournamentId = params.get('tournamentId');
    const matchId = params.get('matchId');
    if (organizationId && tournamentId && matchId) {
      setSelection({
        organizationId,
        tournamentId,
        matchId,
        label: params.get('label') || undefined,
      });
      setSport(requestedSport);
      localStorage.setItem('playsync.scorer.sport', requestedSport);
    } else {
      setSport(
        localStorage.getItem('playsync.scorer.sport') === 'football' ? 'football' : 'cricket',
      );
    }
    setInitialized(true);
    if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js');
  }, []);
  if (!initialized) return null;
  return (
    <>
      {selection ? null : <MatchPicker apiUrl={apiUrl} webUrl={webUrl} />}
      <div className="sport-switcher" aria-label="Scorer sport">
        {selection ? (
          <strong>{sport === 'football' ? 'Football' : 'Cricket'} match scoring</strong>
        ) : (
          <>
            <button
              type="button"
              aria-pressed={sport === 'cricket'}
              onClick={() => {
                localStorage.setItem('playsync.scorer.sport', 'cricket');
                setSport('cricket');
              }}
            >
              Cricket
            </button>
            <button
              type="button"
              aria-pressed={sport === 'football'}
              onClick={() => {
                localStorage.setItem('playsync.scorer.sport', 'football');
                setSport('football');
              }}
            >
              Football
            </button>
          </>
        )}
      </div>
      {sport === 'football' ? (
        <FootballScorer apiUrl={apiUrl} selection={selection} />
      ) : (
        <CricketScorerClient apiUrl={apiUrl} selection={selection} />
      )}
    </>
  );
}
