'use client';

import { AlertDialog, Badge, Button, ScorerShell } from '@playsync/ui';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  commentary,
  project,
  rebuild,
  type CricketEvent,
  type CricketState,
  type InningsState,
  type TeamSide,
} from '@playsync/cricket-engine';
import { apiRequest } from './api-client';
import { BallChip, Panel, PlayerChips, Segmented, Stat, type PlayerOption } from './cricket-ui';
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
type MatchRecord = { id: string; status?: string; participants: MatchParticipant[] };
type RosterEntry = {
  teamId: string;
  player: { id: string; displayName: string; playingRoles: string[] };
};
type PageResult<T> = { items: T[] };
type TournamentRecord = { setting?: { rules?: unknown } | null };
type Tab = 'score' | 'scorecard' | 'balls' | 'sync';
type ExtraKind = 'WD' | 'NB' | 'BYE' | 'LB';
type Sheet =
  | null
  | { kind: 'extra'; extra: ExtraKind }
  | { kind: 'wicket' }
  | { kind: 'endInnings' }
  | { kind: 'more' };

const KEY = 'playsync.scorer.session';
const WICKETS = [
  { kind: 'BOWLED', label: 'Bowled' },
  { kind: 'CAUGHT', label: 'Caught' },
  { kind: 'LBW', label: 'LBW' },
  { kind: 'RUN_OUT', label: 'Run out' },
  { kind: 'STUMPED', label: 'Stumped' },
  { kind: 'HIT_WICKET', label: 'Hit wicket' },
] as const;
const NEEDS_FIELDER = new Set(['CAUGHT', 'STUMPED', 'RUN_OUT']);
const EXTRA_TITLES: Record<ExtraKind, string> = {
  WD: 'Wide',
  NB: 'No-ball',
  BYE: 'Byes',
  LB: 'Leg byes',
};

function settingsFrom(rules: unknown) {
  const source = rules && typeof rules === 'object' ? (rules as Record<string, unknown>) : {};
  const overs = Number(source.overs ?? 20);
  const balls = Number(source.ballsPerOver ?? 6);
  const quota = Number(source.maxOversPerBowler);
  const safeOvers = Number.isInteger(overs) && overs > 0 ? overs : 20;
  return {
    overs: safeOvers,
    ballsPerOver: Number.isInteger(balls) && balls > 0 ? balls : 6,
    /** Only enforced when the tournament sets it; otherwise shown as guidance. */
    maxOversPerBowler: Number.isInteger(quota) && quota > 0 ? quota : undefined,
    suggestedQuota: Math.max(1, Math.ceil(safeOvers / 5)),
  };
}

const toEngine = (events: readonly Event[]): CricketEvent[] =>
  events.map((event) => ({
    sequence: event.sequence,
    id: `event-${event.sequence}`,
    commandId: `command-${event.sequence}`,
    type: event.eventType as CricketEvent['type'],
    version: 1,
    payload: event.payload,
    occurredAt: new Date(0).toISOString(),
  }));
const other = (side: TeamSide): TeamSide => (side === 'A' ? 'B' : 'A');
const roleText = (roles: string[]) =>
  roles
    .map((role) => role.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (letter) => letter.toUpperCase()))
    .join(', ') || undefined;
const oversOf = (balls: number, per: number) => `${Math.floor(balls / per)}.${balls % per}`;
const strikeRate = (runs: number, balls: number) =>
  balls ? ((runs * 100) / balls).toFixed(1) : '—';
const economy = (runs: number, balls: number, per: number) =>
  balls ? ((runs * per) / balls).toFixed(2) : '—';
/** Maps a commentary entry to the same short label the "this over" strip uses. */
function timelineLabel(entry: { label: string; runs: number; wicket?: string | undefined }) {
  const suffix = entry.wicket ? 'W' : '';
  if (entry.label.includes('wide')) return `${entry.runs}WD${suffix}`;
  if (entry.label.includes('no ball')) return `${entry.runs}NB${suffix}`;
  if (entry.label.includes('leg bye')) return `${entry.runs}LB${suffix}`;
  if (entry.label.includes('bye')) return `${entry.runs}B${suffix}`;
  return `${entry.runs}${suffix}`;
}
function tap() {
  try {
    navigator.vibrate?.(12);
  } catch {
    /* vibration is optional */
  }
}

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
  const [status, setStatus] = useState('Select a match to begin.');
  const [busy, setBusy] = useState(false);
  const [baselineReady, setBaselineReady] = useState(false);
  const [match, setMatch] = useState<MatchRecord | null>(null);
  const [roster, setRoster] = useState<RosterEntry[]>([]);
  const [rules, setRules] = useState<unknown>(undefined);
  const [tab, setTab] = useState<Tab>('score');
  const [sheet, setSheet] = useState<Sheet>(null);
  /** Innings shown on the scorecard and ball-by-ball tabs; null follows the live innings. */
  const [inningsTab, setInningsTab] = useState<number | null>(null);
  const [online, setOnline] = useState(true);
  // Innings setup choices.
  const [tossWinner, setTossWinner] = useState<TeamSide | ''>('');
  const [tossDecision, setTossDecision] = useState<'BAT' | 'BOWL' | ''>('');
  const [battingChoice, setBattingChoice] = useState<TeamSide | ''>('');
  const [openers, setOpeners] = useState<string[]>([]);
  const [openingBowler, setOpeningBowler] = useState('');
  // Wicket sheet choices.
  const [wicketKind, setWicketKind] = useState('');
  const [fielder, setFielder] = useState('');
  const [outBatter, setOutBatter] = useState('');
  const [runOutRuns, setRunOutRuns] = useState(0);
  const [incoming, setIncoming] = useState('');
  // Player of the match choice (null follows the recorded pick).
  const [potmChoice, setPotmChoice] = useState<string | null>(null);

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
    const rulesKey = `playsync.scorer.rules:${matchKey}`;
    try {
      const base = `/organizations/${organizationId}/tournaments/${tournamentId}`;
      const [loaded, matches, rosterPage, tournament] = await Promise.all([
        apiRequest<Event[]>(apiUrl, path),
        apiRequest<PageResult<MatchRecord>>(apiUrl, `${base}/matches?pageSize=100`),
        apiRequest<PageResult<RosterEntry>>(apiUrl, `${base}/roster?pageSize=100`),
        apiRequest<TournamentRecord>(apiUrl, base).catch(() => undefined),
      ]);
      setEvents(loaded);
      setMatch(matches.items.find((entry) => entry.id === matchId) ?? null);
      setRoster(rosterPage.items);
      const loadedRules = tournament?.setting?.rules;
      setRules(loadedRules);
      localStorage.setItem(rulesKey, JSON.stringify(loadedRules ?? null));
      await saveOfflineSnapshot(matchKey, loaded);
      setBaselineReady(true);
      setStatus('Server-confirmed state loaded.');
      return loaded.at(-1)?.sequence ?? 0;
    } catch (error) {
      const cached = await loadOfflineSnapshot<Event[]>(matchKey);
      if (cached) {
        setEvents(cached);
        try {
          setRules(JSON.parse(localStorage.getItem(rulesKey) || 'null'));
        } catch {
          /* fall back to default rules */
        }
        setBaselineReady(true);
        setStatus('Offline. Showing the last server-confirmed state from this device.');
        return cached.at(-1)?.sequence ?? 0;
      }
      setStatus(error instanceof Error ? error.message : 'Could not load match events.');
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
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  const settings = useMemo(() => settingsFrom(rules), [rules]);
  const engineSettings = useMemo(
    () => ({ overs: settings.overs, ballsPerOver: settings.ballsPerOver }),
    [settings],
  );
  const lastGood = useRef<CricketState | null>(null);
  const state = useMemo(() => {
    try {
      lastGood.current = rebuild(toEngine(displayEvents), engineSettings);
    } catch {
      /* keep the last valid state while an incomplete stream settles */
    }
    return lastGood.current;
  }, [displayEvents, engineSettings]);
  const view = useMemo(() => (state ? project(state) : null), [state]);
  const balls = useMemo(() => {
    try {
      return commentary(toEngine(displayEvents), engineSettings, 400);
    } catch {
      return [];
    }
  }, [displayEvents, engineSettings]);

  const payloadBySequence = useMemo(
    () => new Map(displayEvents.map((event) => [event.sequence, event.payload])),
    [displayEvents],
  );
  const nameOf = useCallback(
    (id?: string) =>
      (id && roster.find((entry) => entry.player.id === id)?.player.displayName) || '—',
    [roster],
  );
  /** Scorecard-style dismissal text, e.g. "c Nurul Hasan b Taskin Ahmed". */
  const describeDismissal = useCallback(
    (entry: (typeof balls)[number]) => {
      if (!entry.wicket) return '';
      const payload = payloadBySequence.get(entry.sequence) ?? {};
      const fielderId = typeof payload.fielder === 'string' ? payload.fielder : '';
      const fielderName = fielderId ? nameOf(fielderId) : '';
      const bowler = nameOf(entry.bowler);
      switch (entry.wicket) {
        case 'BOWLED':
          return `b ${bowler}`;
        case 'CAUGHT':
          return fielderId && fielderId === entry.bowler
            ? `c & b ${bowler}`
            : fielderName
              ? `c ${fielderName} b ${bowler}`
              : `caught b ${bowler}`;
        case 'LBW':
          return `lbw b ${bowler}`;
        case 'STUMPED':
          return fielderName ? `st ${fielderName} b ${bowler}` : `stumped b ${bowler}`;
        case 'RUN_OUT':
          return fielderName ? `run out (${fielderName})` : 'run out';
        case 'HIT_WICKET':
          return `hit wicket b ${bowler}`;
        default:
          return entry.wicket.replaceAll('_', ' ').toLowerCase();
      }
    },
    [nameOf, payloadBySequence],
  );
  const outBatterOf = useCallback(
    (entry: (typeof balls)[number]) => {
      const payload = payloadBySequence.get(entry.sequence) ?? {};
      return entry.wicket === 'RUN_OUT' && typeof payload.outBatter === 'string'
        ? payload.outBatter
        : entry.batter;
    },
    [payloadBySequence],
  );
  const dismissals = useMemo(() => {
    const map = new Map<string, string>();
    for (const entry of balls) {
      const outId = entry.wicket ? outBatterOf(entry) : undefined;
      if (outId) map.set(`${entry.innings}:${outId}`, describeDismissal(entry));
    }
    return map;
  }, [balls, describeDismissal, outBatterOf]);
  const teamOf = (side?: TeamSide) =>
    match?.participants.find((entry) => entry.side === (side === 'B' ? 'AWAY' : 'HOME'));
  const teamName = (side?: TeamSide) => teamOf(side)?.team.name ?? (side === 'B' ? 'Away' : 'Home');
  const teamShort = (side?: TeamSide) =>
    teamOf(side)?.team.shortName || teamName(side).slice(0, 3).toUpperCase();
  const playersOf = (side?: TeamSide) => {
    const teamId = teamOf(side)?.teamId;
    return roster.filter((entry) => entry.teamId === teamId);
  };

  // ---- Workflow state ----
  const per = settings.ballsPerOver;
  const innings = state?.innings ?? [];
  const current: InningsState | undefined =
    state?.currentInnings === undefined ? undefined : innings[state.currentInnings];
  const matchStarted = Boolean(state && state.status !== 'CREATED');
  const matchFinished = state?.status === 'COMPLETED' || state?.status === 'ABANDONED';
  /** The organizer confirmed the result: scoring and the player of the match are locked. */
  const resultFinal = match?.status === 'FINAL';
  const firstInningsOver = innings.length === 1 && Boolean(current?.ended);
  const canCompleteMatch =
    state?.status === 'LIVE' && innings.length === 2 && Boolean(current?.ended);
  const needsNewInnings = !matchFinished && (innings.length === 0 || firstInningsOver);
  const battersSelected = Boolean(current && Object.keys(current.batters).length);
  const bowlerSelected = Boolean(current && Object.keys(current.bowlers).length);
  const inningsLive = Boolean(current && !current.ended && !matchFinished);
  const needsOpeners = inningsLive && (!battersSelected || !bowlerSelected);
  const activeInnings = [...displayEvents]
    .reverse()
    .find((event) => event.eventType === 'START_INNINGS');
  const inningsEvents = activeInnings
    ? displayEvents.filter((event) => event.sequence > activeInnings.sequence)
    : [];
  const lastBowlingEvent = [...inningsEvents]
    .reverse()
    .find((event) =>
      ['RECORD_DELIVERY', 'SELECT_BOWLER', 'CHANGE_BOWLER'].includes(event.eventType),
    );
  const legalBalls = current?.legalBalls ?? 0;
  const needsBatter = inningsLive && battersSelected && (!current?.striker || !current?.nonStriker);
  const needsBowler =
    inningsLive &&
    bowlerSelected &&
    legalBalls > 0 &&
    legalBalls % per === 0 &&
    lastBowlingEvent?.eventType === 'RECORD_DELIVERY';
  const deliveryReady =
    baselineReady &&
    inningsLive &&
    !needsOpeners &&
    !needsBatter &&
    !needsBowler &&
    offline.leaseOwned &&
    !offline.hasConflict;

  const setupBatting: TeamSide | '' =
    current && !current.ended
      ? current.batting
      : firstInningsOver && innings[0]
        ? other(innings[0].batting)
        : battingChoice ||
          (state?.toss
            ? state.toss.decision === 'BAT'
              ? state.toss.winner
              : other(state.toss.winner)
            : tossWinner && tossDecision
              ? tossDecision === 'BAT'
                ? tossWinner
                : other(tossWinner)
              : '');
  const battingSide = current?.batting;
  const bowlingSide = battingSide ? other(battingSide) : undefined;
  const incomingBatters = current
    ? playersOf(current.batting).filter((entry) => !current.batters[entry.player.id])
    : [];

  // Reset per-innings choices when the innings changes.
  const inningsKey = `${innings.length}:${activeInnings?.sequence ?? 0}`;
  useEffect(() => {
    setOpeners([]);
    setOpeningBowler('');
  }, [inningsKey]);
  // A new innings brings both tabs back to the live innings.
  useEffect(() => {
    setInningsTab(null);
  }, [innings.length]);

  async function submit(payload: Record<string, unknown>, eventType = 'RECORD_DELIVERY') {
    if (busy || !matchId) return;
    await offline.queue({ eventType, payload });
  }
  function score(payload: Record<string, unknown>) {
    if (!deliveryReady) return;
    tap();
    void submit(payload);
  }
  const reversed = useMemo(() => {
    const set = new Set<number>();
    for (const event of displayEvents)
      if (event.eventType === 'REVERSE_EVENT') set.add(Number(event.payload.targetSequence));
    return set;
  }, [displayEvents]);
  const undoTarget = [...displayEvents]
    .reverse()
    .find((event) => event.eventType !== 'REVERSE_EVENT' && !reversed.has(event.sequence));
  const canUndo =
    Boolean(undoTarget) &&
    undoTarget?.eventType !== 'START_MATCH' &&
    offline.leaseOwned &&
    !offline.hasConflict &&
    !matchFinished;
  const lastBall = balls[0];
  function undo() {
    if (!canUndo || !undoTarget) return setStatus('Nothing to undo.');
    tap();
    void submit({ targetSequence: undoTarget.sequence }, 'REVERSE_EVENT');
  }

  async function startInnings() {
    const batting = setupBatting;
    const [striker, nonStriker] = openers;
    if (!batting || !striker || !nonStriker || !openingBowler) return;
    tap();
    if (!matchStarted) await submit({}, 'START_MATCH');
    if (innings.length === 0 && !state?.toss && tossWinner && tossDecision)
      await submit({ winner: tossWinner, decision: tossDecision }, 'RECORD_TOSS');
    if (needsNewInnings) await submit({ batting }, 'START_INNINGS');
    if (needsNewInnings || !battersSelected)
      await submit({ striker, nonStriker }, 'SELECT_OPENING_BATTERS');
    if (needsNewInnings || !bowlerSelected)
      await submit({ bowler: openingBowler }, 'SELECT_BOWLER');
    setOpeners([]);
    setOpeningBowler('');
  }

  function openWicket() {
    if (!deliveryReady) return;
    setWicketKind('');
    setFielder('');
    setOutBatter(current?.striker ?? '');
    setRunOutRuns(0);
    setIncoming('');
    setSheet({ kind: 'wicket' });
  }
  const wicketEndsInnings = Boolean(
    current &&
    (current.wickets + 1 >= 10 ||
      current.legalBalls + 1 >= settings.overs * per ||
      incomingBatters.length === 0),
  );
  const wicketReady =
    Boolean(wicketKind) &&
    (wicketKind !== 'RUN_OUT' || Boolean(outBatter)) &&
    (wicketEndsInnings || Boolean(incoming));
  async function recordWicket() {
    if (!wicketReady) return;
    const payload: Record<string, unknown> = {
      wicket: wicketKind,
      runs: wicketKind === 'RUN_OUT' ? runOutRuns : 0,
    };
    if (fielder) payload.fielder = fielder;
    if (wicketKind === 'RUN_OUT') payload.outBatter = outBatter;
    setSheet(null);
    tap();
    await submit(payload);
    if (incoming && !wicketEndsInnings) await submit({ batter: incoming }, 'RESUME_BATTER');
  }

  // Keyboard shortcuts for desktop scorers.
  const keysRef = useRef({
    deliveryReady,
    sheetOpen: false,
    score,
    undo,
    openWicket,
    swap: () => {},
  });
  keysRef.current = {
    deliveryReady,
    sheetOpen: sheet !== null,
    score,
    undo,
    openWicket,
    swap: () => {
      if (deliveryReady) void submit({}, 'SWAP_STRIKE');
    },
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return;
      const keys = keysRef.current;
      if (keys.sheetOpen || event.ctrlKey || event.metaKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (/^[0-6]$/.test(key)) keys.score({ runs: Number(key) });
      else if (key === 'w') keys.openWicket();
      else if (key === 'u') keys.undo();
      else if (key === 's') keys.swap();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ---- Presentational helpers ----
  const bowlerFigures = (inningsState: InningsState, id: string) => {
    const bowler = inningsState.bowlers[id];
    if (!bowler) return 'Yet to bowl';
    return `${oversOf(bowler.legalBalls, per)}-${bowler.maidens}-${bowler.runs}-${bowler.wickets}`;
  };
  const target = view?.target;
  const ballsLeft = settings.overs * per - legalBalls;
  const runsNeeded = target ? Math.max(0, target - (current?.score ?? 0)) : 0;
  const thisOverRuns = (current?.lastOver ?? []).reduce((total, label) => {
    const value = Number.parseInt(label, 10);
    return total + (Number.isNaN(value) ? 0 : value) + (label.includes('NB') ? 1 : 0);
  }, 0);
  const result = state?.result;
  const resultText = result
    ? result.tie
      ? 'Match tied'
      : result.noResult
        ? 'No result'
        : result.winner
          ? `${teamName(result.winner)} won by ${result.margin}`
          : ''
    : canCompleteMatch && innings[0] && innings[1]
      ? innings[1].score > innings[0].score
        ? `${teamName(innings[1].batting)} win by ${10 - innings[1].wickets} wickets`
        : innings[1].score === innings[0].score
          ? 'Scores level: match tied'
          : `${teamName(innings[0].batting)} win by ${innings[0].score - innings[1].score} runs`
      : '';

  const syncChip = offline.hasConflict ? (
    <button type="button" className="cs-sync cs-sync--danger" onClick={() => setTab('sync')}>
      Conflict
    </button>
  ) : !online ? (
    <button type="button" className="cs-sync cs-sync--warning" onClick={() => setTab('sync')}>
      Offline · {offline.pending.length} saved
    </button>
  ) : offline.pending.length || offline.syncing ? (
    <span className="cs-sync cs-sync--warning">Syncing {offline.pending.length}</span>
  ) : (
    <span className="cs-sync cs-sync--ok">Live · synced</span>
  );

  // ---- Screens ----
  const scoreboard = current ? (
    <section className="cs-board" aria-label="Current score">
      <div className="cs-board__team">
        <span>
          {teamName(current.batting)} · {innings.length === 2 ? '2nd' : '1st'} innings
        </span>
        <strong>
          {current.score}
          <em>/{current.wickets}</em>
        </strong>
        <small>
          {oversOf(legalBalls, per)} / {settings.overs} overs
        </small>
      </div>
      <div className="cs-board__stats">
        <Stat label="CRR" value={view?.runRate.toFixed(2) ?? '0.00'} />
        {target ? <Stat label="Target" value={target} /> : null}
        {target && view?.requiredRunRate !== undefined ? (
          <Stat label="RRR" value={view.requiredRunRate.toFixed(2)} />
        ) : null}
        {!target && innings.length === 1 && legalBalls >= per ? (
          <Stat
            label="Projected"
            value={Math.round((current.score / legalBalls) * settings.overs * per)}
          />
        ) : null}
      </div>
      {target && !current.ended ? (
        <p className="cs-board__equation">
          {teamShort(current.batting)} need <b>{runsNeeded}</b> run{runsNeeded === 1 ? '' : 's'}{' '}
          from <b>{ballsLeft}</b> ball{ballsLeft === 1 ? '' : 's'}
        </p>
      ) : innings.length === 2 && innings[0] ? (
        <p className="cs-board__equation">
          {teamShort(innings[0].batting)} {innings[0].score}/{innings[0].wickets} (
          {oversOf(innings[0].legalBalls, per)})
        </p>
      ) : null}
      {current.striker || current.bowler ? (
        <dl className="cs-board__crease" aria-label="At the crease">
          {[current.striker, current.nonStriker].map((id, index) =>
            id ? (
              <div key={id} className={index === 0 ? 'is-striker' : undefined}>
                <dt>
                  {nameOf(id)}
                  {index === 0 ? <span aria-label="on strike"> ★</span> : null}
                </dt>
                <dd>
                  {current.batters[id]?.runs ?? 0}
                  <small> ({current.batters[id]?.balls ?? 0})</small>
                </dd>
              </div>
            ) : null,
          )}
          {current.bowler ? (
            <div className="is-bowler">
              <dt>{nameOf(current.bowler)}</dt>
              <dd>
                {current.bowlers[current.bowler]?.wickets ?? 0}-
                {current.bowlers[current.bowler]?.runs ?? 0}
                <small> ({oversOf(current.bowlers[current.bowler]?.legalBalls ?? 0, per)})</small>
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}
    </section>
  ) : null;

  const battersCard =
    current && battersSelected ? (
      <Panel
        title="Batting"
        subtitle={
          view?.partnership
            ? `Partnership ${view.partnership.runs} (${view.partnership.balls})`
            : undefined
        }
        actions={
          inningsLive ? (
            <Button
              variant="outline"
              size="sm"
              disabled={!deliveryReady}
              onClick={() => {
                tap();
                void submit({}, 'SWAP_STRIKE');
              }}
            >
              ⇄ Swap strike
            </Button>
          ) : undefined
        }
      >
        <table className="cs-table">
          <thead>
            <tr>
              <th>Batter</th>
              <th>R</th>
              <th>B</th>
              <th>4s</th>
              <th>6s</th>
              <th>SR</th>
            </tr>
          </thead>
          <tbody>
            {[current.striker, current.nonStriker].map((id, index) => {
              const stats = id ? current.batters[id] : undefined;
              return (
                <tr key={id ?? `empty-${index}`} className={index === 0 ? 'is-striker' : ''}>
                  <th scope="row">
                    {id ? (
                      <>
                        {nameOf(id)}
                        {index === 0 ? <span className="cs-strike">★</span> : null}
                      </>
                    ) : (
                      <span className="cs-muted">Waiting for batter</span>
                    )}
                  </th>
                  <td>
                    <b>{stats?.runs ?? '—'}</b>
                  </td>
                  <td>{stats?.balls ?? '—'}</td>
                  <td>{stats?.fours ?? '—'}</td>
                  <td>{stats?.sixes ?? '—'}</td>
                  <td>{stats ? strikeRate(stats.runs, stats.balls) : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {current.bowler ? (
          <table className="cs-table cs-table--bowler">
            <thead>
              <tr>
                <th>Bowler</th>
                <th>O</th>
                <th>M</th>
                <th>R</th>
                <th>W</th>
                <th>Econ</th>
              </tr>
            </thead>
            <tbody>
              {(() => {
                const bowler = current.bowlers[current.bowler];
                return (
                  <tr>
                    <th scope="row">{nameOf(current.bowler)}</th>
                    <td>{oversOf(bowler?.legalBalls ?? 0, per)}</td>
                    <td>{bowler?.maidens ?? 0}</td>
                    <td>{bowler?.runs ?? 0}</td>
                    <td>
                      <b>{bowler?.wickets ?? 0}</b>
                    </td>
                    <td>{economy(bowler?.runs ?? 0, bowler?.legalBalls ?? 0, per)}</td>
                  </tr>
                );
              })()}
            </tbody>
          </table>
        ) : null}
      </Panel>
    ) : null;

  const overStrip = current ? (
    <section className="cs-over" aria-label="This over">
      <span className="cs-over__label">
        {current.overComplete ? 'Last over' : `Over ${Math.floor(legalBalls / per) + 1}`}
      </span>
      <div className="cs-over__balls">
        {current.lastOver.length ? (
          current.lastOver.map((label, index) => <BallChip key={index} label={label} />)
        ) : (
          <span className="cs-muted">New over</span>
        )}
      </div>
      <span className="cs-over__runs">{thisOverRuns} runs</span>
    </section>
  ) : null;

  const pad = (
    <section className="cs-pad" aria-label="Record delivery">
      <div className="cs-pad__grid">
        {[0, 1, 2, 3].map((runs) => (
          <button
            key={runs}
            type="button"
            className={`cs-key${runs === 0 ? ' cs-key--dot' : ''}`}
            disabled={!deliveryReady}
            onClick={() => score({ runs })}
          >
            {runs === 0 ? (
              <>
                0<small>dot</small>
              </>
            ) : (
              runs
            )}
          </button>
        ))}
        <button
          type="button"
          className="cs-key cs-key--four"
          disabled={!deliveryReady}
          onClick={() => score({ runs: 4 })}
        >
          4<small>four</small>
        </button>
        <button
          type="button"
          className="cs-key cs-key--six"
          disabled={!deliveryReady}
          onClick={() => score({ runs: 6 })}
        >
          6<small>six</small>
        </button>
        <button
          type="button"
          className="cs-key"
          disabled={!deliveryReady}
          onClick={() => score({ runs: 5 })}
        >
          5
        </button>
        {(['WD', 'NB', 'BYE', 'LB'] as const).map((extra) => (
          <button
            key={extra}
            type="button"
            className="cs-key cs-key--extra"
            disabled={!deliveryReady}
            onClick={() => setSheet({ kind: 'extra', extra })}
          >
            {extra === 'BYE' ? 'B' : extra}
            <small>{EXTRA_TITLES[extra].toLowerCase()}</small>
          </button>
        ))}
        <button
          type="button"
          className="cs-key cs-key--wicket"
          disabled={!deliveryReady}
          onClick={openWicket}
        >
          OUT<small>wicket</small>
        </button>
      </div>
      <div className="cs-pad__bar">
        <Button variant="outline" disabled={!canUndo} onClick={undo}>
          ↶ Undo{lastBall && undoTarget?.eventType === 'RECORD_DELIVERY' ? ` ${lastBall.over}` : ''}
        </Button>
        <span className="cs-pad__last" aria-live="polite">
          {lastBall
            ? `${lastBall.over} · ${nameOf(lastBall.bowler)} to ${nameOf(lastBall.batter)}: ${lastBall.label}${lastBall.wicket ? ` · OUT (${lastBall.wicket.replace('_', ' ').toLowerCase()})` : ''}`
            : 'Keys: 0–6 runs · W wicket · S swap · U undo'}
        </span>
        <Button
          variant="outline"
          disabled={!inningsLive}
          onClick={() => setSheet({ kind: 'more' })}
        >
          More
        </Button>
      </div>
    </section>
  );

  const nextBatterPanel = needsBatter ? (
    <Panel
      tone="warning"
      title="Next batter"
      subtitle={`${nameOf(current?.striker || current?.nonStriker)} is waiting. Tap the batter walking in.`}
    >
      <PlayerChips
        players={incomingBatters.map((entry) => ({
          id: entry.player.id,
          name: entry.player.displayName,
          meta: roleText(entry.player.playingRoles),
        }))}
        selected={[]}
        onSelect={(id) => {
          tap();
          void submit({ batter: id }, 'RESUME_BATTER');
        }}
        empty="No batters left. End the innings from More."
      />
      {!incomingBatters.length ? (
        <Button variant="outline" onClick={() => setSheet({ kind: 'endInnings' })}>
          End innings
        </Button>
      ) : null}
    </Panel>
  ) : null;

  const bowlerPanel =
    needsBowler && current && bowlingSide ? (
      <Panel
        tone="accent"
        title={`End of over ${legalBalls / per}`}
        subtitle={`${thisOverRuns} run${thisOverRuns === 1 ? '' : 's'} this over · ${current.score}/${current.wickets}. Tap the bowler for the next over.`}
        actions={
          <Button variant="outline" size="sm" disabled={!canUndo} onClick={undo}>
            ↶ Undo last ball
          </Button>
        }
      >
        <div className="cs-over__balls cs-over__balls--summary">
          {current.lastOver.map((label, index) => (
            <BallChip key={index} label={label} />
          ))}
        </div>
        <PlayerChips
          players={playersOf(bowlingSide).map((entry) => {
            const id = entry.player.id;
            const bowled = current.bowlers[id]?.legalBalls ?? 0;
            const quota = settings.maxOversPerBowler ?? settings.suggestedQuota;
            const quotaDone = bowled >= quota * per;
            return {
              id,
              name: entry.player.displayName,
              meta: bowlerFigures(current, id),
              disabled: id === current.bowler || Boolean(settings.maxOversPerBowler && quotaDone),
              tag:
                id === current.bowler ? 'Just bowled' : quotaDone ? `${quota} ov done` : undefined,
            } satisfies PlayerOption;
          })}
          selected={[]}
          onSelect={(id) => {
            tap();
            void submit({ bowler: id }, 'CHANGE_BOWLER');
          }}
        />
      </Panel>
    ) : null;

  const setupPanel = (() => {
    if (!needsNewInnings && !needsOpeners) return null;
    const batting = setupBatting || undefined;
    const fielding = batting ? other(batting) : undefined;
    const lockedSide = innings.length > 0;
    const ready = Boolean(batting && openers.length === 2 && openingBowler);
    return (
      <Panel
        tone="accent"
        title={
          firstInningsOver
            ? 'Innings break'
            : !matchStarted
              ? 'Set up the match'
              : 'Choose the openers'
        }
        subtitle={
          firstInningsOver && innings[0]
            ? `${teamName(innings[0].batting)} made ${innings[0].score}/${innings[0].wickets} in ${oversOf(innings[0].legalBalls, per)} overs. ${teamName(other(innings[0].batting))} need ${innings[0].score + 1} to win.`
            : `${settings.overs} overs a side · ${per} balls an over`
        }
      >
        <ol className="cs-steps">
          {innings.length === 0 && !state?.toss ? (
            <li>
              <h3>Toss</h3>
              <div className="cs-field">
                <span>Won by</span>
                <Segmented
                  label="Toss winner"
                  value={tossWinner}
                  onChange={(value) => {
                    setTossWinner(value);
                    setBattingChoice('');
                  }}
                  options={[
                    { value: 'A' as TeamSide, label: teamName('A') },
                    { value: 'B' as TeamSide, label: teamName('B') },
                  ]}
                />
              </div>
              <div className="cs-field">
                <span>Elected to</span>
                <Segmented
                  label="Toss decision"
                  value={tossDecision}
                  onChange={(value) => {
                    setTossDecision(value);
                    setBattingChoice('');
                  }}
                  options={[
                    { value: 'BAT' as const, label: 'Bat' },
                    { value: 'BOWL' as const, label: 'Bowl' },
                  ]}
                />
              </div>
            </li>
          ) : null}
          <li>
            <h3>Batting {innings.length ? 'now' : 'first'}</h3>
            {lockedSide ? (
              <p className="cs-locked">{batting ? teamName(batting) : '—'}</p>
            ) : (
              <Segmented
                label="Batting team"
                value={setupBatting}
                onChange={(value) => {
                  setBattingChoice(value);
                  setOpeners([]);
                  setOpeningBowler('');
                }}
                options={[
                  { value: 'A' as TeamSide, label: teamName('A') },
                  { value: 'B' as TeamSide, label: teamName('B') },
                ]}
              />
            )}
          </li>
          <li>
            <h3>
              Opening batters <small>Tap the striker first, then the non-striker</small>
            </h3>
            {batting ? (
              <PlayerChips
                players={playersOf(batting).map((entry) => ({
                  id: entry.player.id,
                  name: entry.player.displayName,
                  meta: roleText(entry.player.playingRoles),
                }))}
                selected={openers}
                labels={['Striker', 'Non-striker']}
                onSelect={(id) =>
                  setOpeners((currentOpeners) =>
                    currentOpeners.includes(id)
                      ? currentOpeners.filter((entry) => entry !== id)
                      : currentOpeners.length >= 2
                        ? [currentOpeners[0]!, id]
                        : [...currentOpeners, id],
                  )
                }
                empty="This team has no players yet. Add players in the organizer dashboard."
              />
            ) : (
              <p className="cs-muted">Choose the batting team first.</p>
            )}
          </li>
          <li>
            <h3>Opening bowler</h3>
            {fielding ? (
              <PlayerChips
                players={playersOf(fielding).map((entry) => ({
                  id: entry.player.id,
                  name: entry.player.displayName,
                  meta: roleText(entry.player.playingRoles),
                }))}
                selected={openingBowler ? [openingBowler] : []}
                labels={['Bowling']}
                onSelect={(id) => setOpeningBowler((value) => (value === id ? '' : id))}
                empty="This team has no players yet."
              />
            ) : (
              <p className="cs-muted">Choose the batting team first.</p>
            )}
          </li>
        </ol>
        <div className="cs-cta">
          <Button
            disabled={!ready || busy || !offline.leaseOwned || offline.hasConflict}
            onClick={() => void startInnings()}
          >
            {!matchStarted
              ? 'Start match'
              : firstInningsOver
                ? 'Start 2nd innings'
                : 'Start scoring'}
          </Button>
          {firstInningsOver ? (
            <Button variant="outline" disabled={!canUndo} onClick={undo}>
              ↶ Undo last action
            </Button>
          ) : null}
        </div>
      </Panel>
    );
  })();

  // ---- Player of the match ----
  const recordedPotm = state?.playerOfMatch ?? '';
  const potmSelected = potmChoice ?? recordedPotm;
  const potmCandidates: PlayerOption[] = (['A', 'B'] as TeamSide[])
    .flatMap((side) =>
      playersOf(side).map((entry) => {
        let runs = 0;
        let balls = 0;
        let wickets = 0;
        let conceded = 0;
        let bowled = false;
        for (const entryInnings of innings) {
          const batter = entryInnings.batters[entry.player.id];
          if (batter) {
            runs += batter.runs;
            balls += batter.balls;
          }
          const bowler = entryInnings.bowlers[entry.player.id];
          if (bowler) {
            bowled = true;
            wickets += bowler.wickets;
            conceded += bowler.runs;
          }
        }
        const parts = [
          balls ? `${runs} (${balls})` : '',
          bowled ? `${wickets}/${conceded}` : '',
        ].filter(Boolean);
        return {
          impact: runs + wickets * 20,
          option: {
            id: entry.player.id,
            name: entry.player.displayName,
            meta: `${teamShort(side)}${parts.length ? ` · ${parts.join(' · ')}` : ''}`,
          },
        };
      }),
    )
    .sort((a, b) => b.impact - a.impact)
    .map((entry) => entry.option);
  const potmPicker = (
    <div className="cs-field">
      <span className="cs-field__label">Player of the match</span>
      <PlayerChips
        players={potmCandidates}
        selected={potmSelected ? [potmSelected] : []}
        labels={['🏅 POTM']}
        onSelect={(id) => setPotmChoice(potmSelected === id ? '' : id)}
        empty="No players on the team lists."
      />
    </div>
  );
  async function savePlayerOfMatch() {
    if (potmSelected === recordedPotm) return;
    tap();
    await submit({ player: potmSelected || null }, 'SET_PLAYER_OF_MATCH');
    setPotmChoice(null);
  }

  const completePanel = canCompleteMatch ? (
    <Panel
      tone="success"
      title="Both innings complete"
      subtitle="Check the scorecard, pick the player of the match, then confirm the result."
    >
      <p className="cs-result">{resultText}</p>
      {potmPicker}
      <div className="cs-cta">
        <Button
          onClick={() => {
            tap();
            void (async () => {
              if (potmSelected !== recordedPotm)
                await submit({ player: potmSelected || null }, 'SET_PLAYER_OF_MATCH');
              setPotmChoice(null);
              await submit({}, 'COMPLETE_MATCH');
            })();
          }}
        >
          Confirm result
        </Button>
        <Button variant="outline" disabled={!canUndo} onClick={undo}>
          ↶ Undo last action
        </Button>
      </div>
    </Panel>
  ) : null;

  const finishedPanel = matchFinished ? (
    <Panel
      tone="success"
      title="Match complete"
      subtitle={
        resultFinal
          ? 'The organizer confirmed the result. It can no longer be changed here.'
          : 'The result is published.'
      }
    >
      <p className="cs-result">{state?.status === 'ABANDONED' ? 'Match abandoned' : resultText}</p>
      {state?.status === 'COMPLETED' ? (
        <>
          {recordedPotm ? (
            <p className="cs-potm">
              🏅 Player of the match: <strong>{nameOf(recordedPotm)}</strong>
            </p>
          ) : null}
          {resultFinal ? null : (
            <>
              {potmPicker}
              <div className="cs-cta">
                <Button
                  disabled={potmSelected === recordedPotm}
                  onClick={() => void savePlayerOfMatch()}
                >
                  {recordedPotm ? 'Update player of the match' : 'Save player of the match'}
                </Button>
              </div>
            </>
          )}
        </>
      ) : null}
    </Panel>
  ) : null;

  const shownInnings = Math.min(inningsTab ?? innings.length, Math.max(1, innings.length));
  const inningsSwitcher = (
    <div className="cs-innings-tabs" role="tablist" aria-label="Innings">
      {[0, 1].map((index) => {
        const entry = innings[index];
        return (
          <button
            key={index}
            type="button"
            role="tab"
            aria-selected={shownInnings === index + 1}
            disabled={!entry}
            onClick={() => setInningsTab(index + 1)}
          >
            <span>{index === 0 ? '1st innings' : '2nd innings'}</span>
            <small>
              {entry
                ? `${teamShort(entry.batting)} ${entry.score}/${entry.wickets} (${oversOf(entry.legalBalls, per)})${!entry.ended && !matchFinished ? ' · live' : ''}`
                : 'Yet to start'}
            </small>
          </button>
        );
      })}
    </div>
  );

  const scorecard = (
    <div className="cs-stack">
      {innings.length ? inningsSwitcher : null}
      {innings.length ? (
        innings.map((entry, index) => {
          if (index !== shownInnings - 1) return null;
          const extras =
            entry.extras.wides +
            entry.extras.noBalls +
            entry.extras.byes +
            entry.extras.legByes +
            entry.extras.penalty;
          return (
            <Panel
              key={index}
              title={`${teamName(entry.batting)} · ${index === 0 ? '1st' : '2nd'} innings`}
              subtitle={`${entry.score}/${entry.wickets} (${oversOf(entry.legalBalls, per)} ov)`}
            >
              <div className="cs-scorecard">
                <div className="cs-scorecard__col">
                  <table className="cs-table">
                    <thead>
                      <tr>
                        <th>Batter</th>
                        <th>R</th>
                        <th>B</th>
                        <th>4s</th>
                        <th>6s</th>
                        <th>SR</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(entry.batters).map(([id, stats]) => (
                        <tr key={id}>
                          <th scope="row">
                            {nameOf(id)}
                            <small className="cs-dismissal">
                              {stats.out
                                ? (dismissals.get(`${index + 1}:${id}`) ?? 'out')
                                : id === entry.striker || id === entry.nonStriker
                                  ? entry.ended
                                    ? 'not out'
                                    : 'batting'
                                  : 'retired'}
                            </small>
                          </th>
                          <td>
                            <b>{stats.runs}</b>
                          </td>
                          <td>{stats.balls}</td>
                          <td>{stats.fours}</td>
                          <td>{stats.sixes}</td>
                          <td>{strikeRate(stats.runs, stats.balls)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="cs-extras">
                    Extras {extras} (wd {entry.extras.wides}, nb {entry.extras.noBalls}, b{' '}
                    {entry.extras.byes}, lb {entry.extras.legByes})
                    {entry.fallOfWickets.length
                      ? ` · FoW: ${entry.fallOfWickets
                          .map(
                            (fall) =>
                              `${fall.score}-${fall.wicket} (${nameOf(fall.batter)}, ${oversOf(fall.ball, per)})`,
                          )
                          .join(', ')}`
                      : ''}
                  </p>
                </div>
                <div className="cs-scorecard__col">
                  <table className="cs-table">
                    <thead>
                      <tr>
                        <th>Bowler</th>
                        <th>O</th>
                        <th>M</th>
                        <th>R</th>
                        <th>W</th>
                        <th>Econ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(entry.bowlers).map(([id, stats]) => (
                        <tr key={id}>
                          <th scope="row">{nameOf(id)}</th>
                          <td>{oversOf(stats.legalBalls, per)}</td>
                          <td>{stats.maidens}</td>
                          <td>{stats.runs}</td>
                          <td>
                            <b>{stats.wickets}</b>
                          </td>
                          <td>{economy(stats.runs, stats.legalBalls, per)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </Panel>
          );
        })
      ) : (
        <p className="cs-muted">The scorecard appears once the first innings starts.</p>
      )}
    </div>
  );

  const groupedBalls = useMemo(() => {
    const groups: Array<{
      key: string;
      innings: number;
      title: string;
      runs: number;
      items: typeof balls;
    }> = [];
    for (const entry of balls) {
      const overNumber = Number(entry.over.split('.')[0]) + 1;
      const key = `${entry.innings}-${overNumber}`;
      let group = groups.find((candidate) => candidate.key === key);
      if (!group) {
        group = {
          key,
          innings: entry.innings,
          title: `Over ${overNumber}`,
          runs: 0,
          items: [],
        };
        groups.push(group);
      }
      group.runs += entry.runs;
      group.items.push(entry);
    }
    return groups;
  }, [balls]);

  const shownGroups = groupedBalls.filter((group) => group.innings === shownInnings);
  const timeline = (
    <div className="cs-stack">
      {innings.length ? inningsSwitcher : null}
      {shownGroups.length ? (
        shownGroups.map((group) => (
          <Panel key={group.key} title={group.title} subtitle={`${group.runs} runs`}>
            <ol className="cs-balls">
              {group.items.map((entry) => (
                <li key={entry.sequence}>
                  <span className="cs-balls__over">{entry.over}</span>
                  <span>
                    <strong>
                      {nameOf(entry.bowler)} to {nameOf(entry.batter)}
                    </strong>
                    <small>
                      {[
                        entry.label,
                        entry.wicket
                          ? `OUT: ${nameOf(outBatterOf(entry))} ${describeDismissal(entry)}`
                          : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  </span>
                  <BallChip label={timelineLabel(entry)} />
                </li>
              ))}
            </ol>
          </Panel>
        ))
      ) : (
        <p className="cs-muted">No balls bowled yet.</p>
      )}
    </div>
  );

  const syncTab = (
    <div className="cs-stack">
      <Panel
        title="Sync and safety"
        subtitle="Every tap is saved on this device first, then uploaded in order."
      >
        <div className="cs-badges">
          <Badge tone={online ? 'success' : 'warning'}>{online ? 'Online' : 'Offline'}</Badge>
          <Badge tone={offline.leaseOwned ? 'success' : 'warning'}>
            {offline.leaseOwned ? 'This tab is the scorer' : 'Read-only: scoring in another tab'}
          </Badge>
          <Badge
            tone={offline.hasConflict ? 'danger' : offline.pending.length ? 'warning' : 'success'}
          >
            {offline.hasConflict
              ? 'Conflict needs review'
              : `${offline.pending.length} waiting to upload`}
          </Badge>
          <Badge tone="neutral">{events.length} events on server</Badge>
        </div>
        {offline.hasConflict ? (
          <p className="cs-warning">
            {offline.conflictError ||
              'The server rejected a command or the match changed on another device.'}
          </p>
        ) : null}
        <div className="cs-cta">
          {offline.hasConflict ? (
            <>
              <Button onClick={() => void offline.resolveConflict()}>Reload and re-apply</Button>
              <Button variant="outline" onClick={() => void offline.discardConflicts()}>
                Discard rejected command
              </Button>
            </>
          ) : null}
          <Button
            variant="outline"
            disabled={!offline.pending.length || offline.syncing || offline.hasConflict}
            onClick={() => void offline.synchronize()}
          >
            Retry upload
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => void loadEvents()}>
            Reload match
          </Button>
          <Button
            variant="outline"
            disabled={!offline.pending.length}
            onClick={offline.exportRecovery}
          >
            Export recovery file
          </Button>
        </div>
        <p className="cs-muted" aria-live="polite">
          {status}
        </p>
      </Panel>
      {!selection ? (
        <Panel title="Open a match by ID" subtitle="Use the IDs from the organizer match URL.">
          <div className="cs-ids">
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
            <Button
              onClick={() => {
                localStorage.setItem(
                  KEY,
                  JSON.stringify({ matchId, organizationId, tournamentId }),
                );
                void loadEvents();
              }}
            >
              Load match
            </Button>
          </div>
        </Panel>
      ) : null}
    </div>
  );

  const scoreTab = !matchId ? (
    <Panel
      title="No match selected"
      subtitle="Pick a match above, or open one from the organizer dashboard."
    />
  ) : !baselineReady || !state ? (
    <Panel title="Loading match…" subtitle={status} />
  ) : (
    <div className="cs-score-layout">
      <div className="cs-score-layout__main">
        {offline.hasConflict ? (
          <p className="cs-warning">
            Scoring is paused: the match changed elsewhere.{' '}
            <button type="button" className="cs-link" onClick={() => setTab('sync')}>
              Review
            </button>
          </p>
        ) : null}
        {!offline.leaseOwned ? (
          <p className="cs-warning">
            This match is being scored in another tab. This view is read-only.
          </p>
        ) : null}
        {finishedPanel}
        {scoreboard}
        {completePanel}
        {setupPanel}
        {nextBatterPanel}
        {bowlerPanel}
        {inningsLive && !needsOpeners && !needsBowler ? overStrip : null}
        {inningsLive && !needsOpeners && !needsBowler && !needsBatter ? pad : null}
      </div>
      <aside className="cs-score-layout__side">{battersCard}</aside>
    </div>
  );

  const extraSheet = sheet?.kind === 'extra' ? sheet.extra : null;
  const extraOptions: Array<{ label: string; payload: Record<string, unknown> }> =
    extraSheet === 'WD'
      ? [0, 1, 2, 3, 4].map((ran) => ({
          label:
            ran === 0
              ? 'Wide'
              : ran === 4
                ? 'Wide + 4 (boundary)'
                : `Wide + ${ran} run${ran === 1 ? '' : 's'}`,
          payload: { wides: 1 + ran },
        }))
      : extraSheet === 'NB'
        ? [
            ...[0, 1, 2, 3, 4, 6].map((runs) => ({
              label: runs === 0 ? 'No-ball' : `No-ball + ${runs} off the bat`,
              payload: { noBall: true, runs },
            })),
            ...[1, 2].map((byes) => ({
              label: `No-ball + ${byes} bye${byes === 1 ? '' : 's'}`,
              payload: { noBall: true, byes },
            })),
          ]
        : extraSheet
          ? [1, 2, 3, 4].map((runs) => ({
              label: `${runs} ${extraSheet === 'BYE' ? 'bye' : 'leg bye'}${runs === 1 ? '' : 's'}${runs === 4 ? ' (boundary)' : ''}`,
              payload: extraSheet === 'BYE' ? { byes: runs } : { legByes: runs },
            }))
          : [];

  return (
    <ScorerShell
      matchLabel={
        selection?.label || (current ? `${teamShort('A')} vs ${teamShort('B')}` : 'Cricket scorer')
      }
      status={syncChip}
      navigation={false}
    >
      <nav className="cs-tabs" aria-label="Scorer sections">
        {(
          [
            ['score', 'Score'],
            ['scorecard', 'Scorecard'],
            ['balls', 'Ball by ball'],
            ['sync', offline.pending.length ? `Sync (${offline.pending.length})` : 'Sync'],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-current={tab === value ? 'page' : undefined}
            onClick={() => setTab(value)}
          >
            {label}
          </button>
        ))}
      </nav>
      {tab === 'score'
        ? scoreTab
        : tab === 'scorecard'
          ? scorecard
          : tab === 'balls'
            ? timeline
            : syncTab}

      <AlertDialog
        open={Boolean(extraSheet)}
        title={extraSheet ? EXTRA_TITLES[extraSheet] : ''}
        onOpenChange={(open) => {
          if (!open) setSheet(null);
        }}
      >
        <p className="cs-muted">
          {extraSheet === 'WD'
            ? 'Runs the batters took on top of the wide.'
            : extraSheet === 'NB'
              ? 'Runs off the bat go to the batter; the no-ball adds 1.'
              : 'Runs taken without the bat. The ball counts.'}
        </p>
        <div className="cs-options">
          {extraOptions.map((option) => (
            <button
              key={option.label}
              type="button"
              className="cs-option"
              onClick={() => {
                setSheet(null);
                score(option.payload);
              }}
            >
              {option.label}
            </button>
          ))}
        </div>
      </AlertDialog>

      <AlertDialog
        open={sheet?.kind === 'wicket'}
        title="Wicket"
        onOpenChange={(open) => {
          if (!open) setSheet(null);
        }}
      >
        <div className="cs-wicket">
          <h3>
            How out? <small>{nameOf(current?.striker)} is on strike</small>
          </h3>
          <div className="cs-options cs-options--grid">
            {WICKETS.map((option) => (
              <button
                key={option.kind}
                type="button"
                className="cs-option"
                aria-pressed={wicketKind === option.kind}
                onClick={() => {
                  setWicketKind(option.kind);
                  if (!NEEDS_FIELDER.has(option.kind)) setFielder('');
                  if (option.kind !== 'RUN_OUT') setOutBatter(current?.striker ?? '');
                }}
              >
                {option.label}
              </button>
            ))}
          </div>
          {wicketKind === 'RUN_OUT' && current ? (
            <>
              <h3>Who is out?</h3>
              <Segmented
                label="Batter run out"
                value={outBatter}
                onChange={setOutBatter}
                options={[current.striker, current.nonStriker]
                  .filter((id): id is string => Boolean(id))
                  .map((id) => ({
                    value: id,
                    label: `${nameOf(id)}${id === current.striker ? ' ★' : ''}`,
                  }))}
              />
              <h3>Runs completed before the run-out</h3>
              <Segmented
                label="Runs completed"
                value={String(runOutRuns) as '0' | '1' | '2' | '3'}
                onChange={(value) => setRunOutRuns(Number(value))}
                options={(['0', '1', '2', '3'] as const).map((value) => ({ value, label: value }))}
              />
            </>
          ) : null}
          {wicketKind && !wicketEndsInnings ? (
            <>
              <h3>Next batter</h3>
              <PlayerChips
                players={incomingBatters.map((entry) => ({
                  id: entry.player.id,
                  name: entry.player.displayName,
                  meta: roleText(entry.player.playingRoles),
                }))}
                selected={incoming ? [incoming] : []}
                labels={['Walking in']}
                onSelect={(id) => setIncoming((value) => (value === id ? '' : id))}
              />
            </>
          ) : wicketKind ? (
            <p className="cs-muted">This wicket ends the innings.</p>
          ) : null}
          {NEEDS_FIELDER.has(wicketKind) && bowlingSide ? (
            <>
              <h3>
                {wicketKind === 'CAUGHT'
                  ? 'Caught by'
                  : wicketKind === 'STUMPED'
                    ? 'Wicket-keeper'
                    : 'Fielder'}{' '}
                <small>optional</small>
              </h3>
              <PlayerChips
                players={playersOf(bowlingSide).map((entry) => ({
                  id: entry.player.id,
                  name: entry.player.displayName,
                  tag: entry.player.id === current?.bowler ? 'Bowler' : undefined,
                }))}
                selected={fielder ? [fielder] : []}
                labels={['Fielder']}
                onSelect={(id) => setFielder((value) => (value === id ? '' : id))}
              />
            </>
          ) : null}
        </div>
        <div className="cs-cta">
          <Button variant="danger" disabled={!wicketReady} onClick={() => void recordWicket()}>
            {!wicketKind
              ? 'Choose how out'
              : wicketKind === 'RUN_OUT' && !outBatter
                ? 'Choose who is out'
                : !wicketEndsInnings && !incoming
                  ? 'Choose the next batter'
                  : 'Record wicket'}
          </Button>
          <Button variant="outline" onClick={() => setSheet(null)}>
            Cancel
          </Button>
        </div>
      </AlertDialog>

      <AlertDialog
        open={sheet?.kind === 'more'}
        title="More actions"
        onOpenChange={(open) => {
          if (!open) setSheet(null);
        }}
      >
        <div className="cs-options">
          {[1, 5].map((runs) => (
            <button
              key={runs}
              type="button"
              className="cs-option"
              disabled={!deliveryReady}
              onClick={() => {
                setSheet(null);
                score({ penalty: runs });
              }}
            >
              {runs} penalty run{runs === 1 ? '' : 's'} to the batting side
            </button>
          ))}
          <button
            type="button"
            className="cs-option"
            disabled={!deliveryReady}
            onClick={() => {
              setSheet(null);
              void submit({}, 'SWAP_STRIKE');
            }}
          >
            Swap strike
          </button>
          <button
            type="button"
            className="cs-option cs-option--danger"
            disabled={!inningsLive}
            onClick={() => setSheet({ kind: 'endInnings' })}
          >
            End innings (all out or declared)
          </button>
        </div>
      </AlertDialog>

      <AlertDialog
        open={sheet?.kind === 'endInnings'}
        title="End this innings?"
        onOpenChange={(open) => {
          if (!open) setSheet(null);
        }}
      >
        <p>
          The innings closes at {current?.score ?? 0}/{current?.wickets ?? 0} in{' '}
          {oversOf(legalBalls, per)} overs. You can undo this afterwards.
        </p>
        <div className="cs-cta">
          <Button
            variant="danger"
            onClick={() => {
              setSheet(null);
              void submit({}, 'END_INNINGS');
            }}
          >
            End innings
          </Button>
          <Button variant="outline" onClick={() => setSheet(null)}>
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
      {selection ? null : (
        <div className="sport-switcher" aria-label="Scorer sport">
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
        </div>
      )}
      {sport === 'football' ? (
        <FootballScorer apiUrl={apiUrl} selection={selection} />
      ) : (
        <CricketScorerClient apiUrl={apiUrl} selection={selection} />
      )}
    </>
  );
}
