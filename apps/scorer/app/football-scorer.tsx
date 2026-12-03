'use client';

import { AlertDialog, Button, ScorerShell } from '@playsync/ui';
import {
  minuteLabel,
  project,
  rebuild,
  type FootballEvent,
  type FootballEventType,
  type MatchPhase,
  type TeamStats,
} from '@playsync/football-engine';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest } from './api-client';
import { Panel, PlayerChips, Segmented } from './cricket-ui';
import { loadOfflineSnapshot, saveOfflineSnapshot } from './offline-queue';
import { useOfflineScoring } from './use-offline-scoring';
import type { ScorerSelection } from './scorer-selection';

type Side = 'HOME' | 'AWAY';
type ServerEvent = {
  id: string;
  commandId: string;
  sequence: number;
  eventType: FootballEventType;
  eventVersion: number;
  payload: Record<string, unknown>;
  occurredAt: string;
};
type RosterEntry = {
  teamId: string;
  shirtNumber?: string | null;
  jerseyNumber?: number | null;
  roleLabel?: string | null;
  isCaptain?: boolean;
  isWicketkeeper?: boolean;
  player: { id: string; displayName: string; footballPosition?: string | null };
};
type FootballSummary = {
  settings: {
    playersPerSide?: number;
    halfMinutes: number;
    extraTimeMinutes: number;
    extraTimeEnabled: boolean;
    penaltyShootoutEnabled: boolean;
    substitutionLimit: number;
    squadLimit: number;
  } & Record<string, unknown>;
  matches: Array<{
    id: string;
    code: string;
    participants: Array<{
      side: Side;
      teamId: string;
      team: { name: string; shortName?: string | null; primaryColor?: string | null };
    }>;
  }>;
  roster: RosterEntry[];
};

type SheetKind =
  | 'goal'
  | 'card'
  | 'sub'
  | 'shot'
  | 'corner'
  | 'foul'
  | 'offside'
  | 'missedPen'
  | 'shootout';
type Sheet = {
  kind: SheetKind;
  side: Side | '';
  player: string;
  related: string;
  variant: string;
  occurredAt: string;
  clock: string;
};
type Tab = 'live' | 'lineups' | 'timeline' | 'stats' | 'sync';

const KEY = 'playsync.football-scorer.session';
const ACTIVE: MatchPhase[] = ['FIRST_HALF', 'SECOND_HALF', 'EXTRA_TIME_FIRST', 'EXTRA_TIME_SECOND'];
const PHASE_LABEL: Record<MatchPhase, string> = {
  PRE_MATCH: 'Pre-match',
  FIRST_HALF: '1st half',
  HALF_TIME: 'Half-time',
  SECOND_HALF: '2nd half',
  FULL_TIME: 'Full-time',
  EXTRA_TIME_FIRST: 'Extra time · 1st',
  EXTRA_TIME_BREAK: 'Extra time break',
  EXTRA_TIME_SECOND: 'Extra time · 2nd',
  SHOOTOUT: 'Penalty shootout',
  COMPLETED: 'Full-time',
  ABANDONED: 'Abandoned',
};
const EVENT_LABEL: Partial<Record<FootballEventType, string>> = {
  CONFIRM_LINEUP: 'Lineup confirmed',
  START_MATCH: 'Match started',
  START_FIRST_HALF: 'Kick-off',
  END_FIRST_HALF: 'Half-time',
  START_SECOND_HALF: '2nd half started',
  END_SECOND_HALF: 'Full-time',
  PAUSE_CLOCK: 'Clock paused',
  RESUME_CLOCK: 'Clock resumed',
  SET_ADDED_TIME: 'Added time',
  RECORD_GOAL: 'Goal',
  RECORD_OWN_GOAL: 'Own goal',
  RECORD_PENALTY_GOAL: 'Penalty goal',
  RECORD_MISSED_PENALTY: 'Penalty missed',
  RECORD_ASSIST: 'Assist',
  GIVE_YELLOW_CARD: 'Yellow card',
  GIVE_SECOND_YELLOW: 'Second yellow',
  GIVE_RED_CARD: 'Red card',
  SUBSTITUTE_PLAYER: 'Substitution',
  START_EXTRA_TIME: 'Extra time started',
  END_EXTRA_TIME_FIRST: 'Extra time break',
  START_EXTRA_TIME_SECOND: 'Extra time 2nd started',
  END_EXTRA_TIME: 'Extra time ended',
  START_PENALTY_SHOOTOUT: 'Shootout started',
  RECORD_SHOOTOUT_ATTEMPT: 'Shootout kick',
  ABANDON_MATCH: 'Match abandoned',
  COMPLETE_MATCH: 'Match finished',
  RECORD_SHOT: 'Shot',
  RECORD_CORNER: 'Corner',
  RECORD_FOUL: 'Foul',
  RECORD_OFFSIDE: 'Offside',
};
const SHOT_OUTCOMES = [
  { value: 'ON_TARGET', label: 'On target' },
  { value: 'OFF_TARGET', label: 'Off target' },
  { value: 'BLOCKED', label: 'Blocked' },
  { value: 'WOODWORK', label: 'Hit post' },
] as const;
const ZERO_STATS: TeamStats = {
  shots: 0,
  shotsOnTarget: 0,
  corners: 0,
  fouls: 0,
  offsides: 0,
  saves: 0,
  yellowCards: 0,
  redCards: 0,
};

const asEngineEvent = (event: ServerEvent): FootballEvent => ({
  sequence: event.sequence,
  id: event.id,
  commandId: event.commandId,
  type: event.eventType,
  version: event.eventVersion,
  payload: event.payload,
  occurredAt: event.occurredAt,
});
const other = (side: Side): Side => (side === 'HOME' ? 'AWAY' : 'HOME');
const jerseyOf = (entry?: RosterEntry) =>
  entry?.jerseyNumber ?? (entry?.shirtNumber ? Number(entry.shirtNumber) || null : null);
const isKeeper = (entry: RosterEntry) =>
  Boolean(entry.isWicketkeeper) ||
  /goal ?keeper|^gk$/i.test(entry.roleLabel ?? '') ||
  /goal ?keeper|^gk$/i.test(entry.player.footballPosition ?? '');
const tap = () => {
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate?.(12);
};

export function FootballScorer({
  apiUrl,
  selection,
}: {
  apiUrl: string;
  selection?: ScorerSelection | undefined;
}) {
  const [organizationId, setOrganizationId] = useState('');
  const [tournamentId, setTournamentId] = useState('');
  const [matchId, setMatchId] = useState('');
  const [events, setEvents] = useState<ServerEvent[]>([]);
  const [summary, setSummary] = useState<FootballSummary | null>(null);
  const [status, setStatus] = useState('Load a football match to begin.');
  const [busy, setBusy] = useState(false);
  const [baselineReady, setBaselineReady] = useState(false);
  const [online, setOnline] = useState(true);
  const [tab, setTab] = useState<Tab>('live');
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [confirm, setConfirm] = useState<null | {
    title: string;
    body: string;
    action: string;
    danger?: boolean;
    run: () => void;
  }>(null);
  const [lineupSide, setLineupSide] = useState<Side>('HOME');
  const [drafts, setDrafts] = useState<
    Partial<Record<Side, { starters: string[]; goalkeeperId: string; captainId: string }>>
  >({});
  const [, tick] = useState(0);

  useEffect(() => {
    if (selection) {
      setOrganizationId(selection.organizationId);
      setTournamentId(selection.tournamentId);
      setMatchId(selection.matchId);
      localStorage.setItem(KEY, JSON.stringify(selection));
      return;
    }
    const saved = localStorage.getItem(KEY);
    if (!saved) return;
    try {
      const value = JSON.parse(saved) as Record<string, string>;
      setOrganizationId(value.organizationId ?? '');
      setTournamentId(value.tournamentId ?? '');
      setMatchId(value.matchId ?? '');
    } catch {
      localStorage.removeItem(KEY);
    }
  }, [selection]);

  useEffect(() => {
    const timer = window.setInterval(() => tick((value) => value + 1), 1000);
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  const eventPath = useMemo(
    () => `/organizations/${organizationId}/tournaments/${tournamentId}/matches/${matchId}/events`,
    [organizationId, tournamentId, matchId],
  );
  const matchKey = useMemo(
    () =>
      matchId && organizationId && tournamentId
        ? `football:${organizationId}:${tournamentId}:${matchId}`
        : '',
    [matchId, organizationId, tournamentId],
  );
  const load = useCallback(async () => {
    if (!organizationId || !tournamentId || !matchId) return;
    setBusy(true);
    setBaselineReady(false);
    try {
      const [loadedSummary, loadedEvents] = await Promise.all([
        apiRequest<FootballSummary>(
          apiUrl,
          `/organizations/${organizationId}/tournaments/${tournamentId}/football`,
        ),
        apiRequest<ServerEvent[]>(apiUrl, eventPath),
      ]);
      setSummary(loadedSummary);
      setEvents(loadedEvents);
      await saveOfflineSnapshot(matchKey, { summary: loadedSummary, events: loadedEvents });
      setBaselineReady(true);
      localStorage.setItem(KEY, JSON.stringify({ organizationId, tournamentId, matchId }));
      setStatus('Match loaded.');
      return loadedEvents.at(-1)?.sequence ?? 0;
    } catch (error) {
      const cached = await loadOfflineSnapshot<{
        summary: FootballSummary;
        events: ServerEvent[];
      }>(matchKey);
      if (cached) {
        setSummary(cached.summary);
        setEvents(cached.events);
        setBaselineReady(true);
        setStatus('Offline. Showing the last saved match state.');
        return cached.events.at(-1)?.sequence ?? 0;
      }
      setStatus(error instanceof Error ? error.message : 'Unable to load football match.');
    } finally {
      setBusy(false);
    }
  }, [apiUrl, eventPath, matchId, matchKey, organizationId, tournamentId]);
  useEffect(() => {
    if (organizationId && tournamentId && matchId) void load();
  }, [load, matchId, organizationId, tournamentId]);
  const onAccepted = useCallback((saved: ServerEvent) => {
    setEvents((current) =>
      current.some((event) => event.sequence === saved.sequence) ? current : [...current, saved],
    );
  }, []);
  const offline = useOfflineScoring<ServerEvent>({
    apiUrl,
    path: eventPath,
    matchKey,
    serverVersion: events.at(-1)?.sequence ?? 0,
    enabled: Boolean(matchKey && baselineReady),
    onAccepted,
    onStatus: setStatus,
    reloadServer: load,
  });
  const displayEvents = useMemo<ServerEvent[]>(
    () => [
      ...events,
      ...offline.pending.map((command) => ({
        id: `offline-${command.commandId}`,
        commandId: command.commandId,
        sequence: command.expectedVersion + 1,
        eventType: command.eventType as FootballEventType,
        eventVersion: 1,
        payload: command.payload,
        occurredAt: command.occurredAt,
      })),
    ],
    [events, offline.pending],
  );
  const settings = summary?.settings;
  const state = useMemo(() => {
    try {
      return rebuild(displayEvents.map(asEngineEvent), settings ?? {});
    } catch {
      return null;
    }
  }, [displayEvents, settings]);
  const view = state ? project(state, Date.now()) : null;
  const match = summary?.matches.find((entry) => entry.id === matchId);
  const teamOf = (side: Side) => match?.participants.find((entry) => entry.side === side);
  const teamName = (side: Side) => teamOf(side)?.team.name ?? (side === 'HOME' ? 'Home' : 'Away');
  const teamShort = (side: Side) =>
    teamOf(side)?.team.shortName || teamName(side).slice(0, 3).toUpperCase();
  const teamColor = (side: Side) =>
    teamOf(side)?.team.primaryColor || (side === 'HOME' ? '#2563eb' : '#dc2626');
  const rosterOf = useCallback(
    (side: Side) => {
      const teamId = match?.participants.find((entry) => entry.side === side)?.teamId;
      return (summary?.roster ?? [])
        .filter((entry) => entry.teamId === teamId)
        .sort(
          (a, b) =>
            (jerseyOf(a) ?? 999) - (jerseyOf(b) ?? 999) ||
            a.player.displayName.localeCompare(b.player.displayName),
        );
    },
    [match, summary],
  );
  const rosterById = new Map((summary?.roster ?? []).map((entry) => [entry.player.id, entry]));
  const nameOf = (id?: string) =>
    id ? (rosterById.get(id)?.player.displayName ?? 'Unknown player') : '';
  const numberOf = (id?: string) => (id ? jerseyOf(rosterById.get(id)) : null);
  const playerLabel = (id?: string) => {
    const number = numberOf(id);
    return number !== null ? `${number}. ${nameOf(id)}` : nameOf(id);
  };
  const minuteText = (minute: number, phase?: MatchPhase) =>
    settings ? minuteLabel(minute, phase, settings) : `${minute}'`;
  const playersPerSide = settings?.playersPerSide ?? 11;
  const phase = view?.phase ?? 'PRE_MATCH';
  const active = ACTIVE.includes(phase);
  const blocked =
    busy || offline.syncing || offline.hasConflict || !baselineReady || !offline.leaseOwned;
  const stats = (side: Side): TeamStats => view?.stats?.[side] ?? ZERO_STATS;
  const sentOff = new Set(state?.sentOff ?? []);
  const yellowCount = state?.yellowCards ?? {};

  // Default lineup drafts: goalkeeper first, then by jersey number.
  useEffect(() => {
    if (!summary || !match) return;
    setDrafts((current) => {
      const next = { ...current };
      for (const side of ['HOME', 'AWAY'] as const) {
        if (next[side]) continue;
        const roster = rosterOf(side);
        const keeper = roster.find(isKeeper);
        const ordered = keeper ? [keeper, ...roster.filter((entry) => entry !== keeper)] : roster;
        const starters = ordered.slice(0, playersPerSide).map((entry) => entry.player.id);
        next[side] = {
          starters,
          goalkeeperId: keeper?.player.id ?? starters[0] ?? '',
          captainId:
            roster.find((entry) => entry.isCaptain && starters.includes(entry.player.id))?.player
              .id ?? '',
        };
      }
      return next;
    });
  }, [summary, match, rosterOf, playersPerSide]);

  async function command(
    type: FootballEventType,
    payload: Record<string, unknown> = {},
    occurredAt?: string,
  ) {
    if (blocked) {
      setStatus(
        offline.hasConflict
          ? 'Fix the rejected action in Sync before continuing.'
          : 'Wait for the scorer to finish loading.',
      );
      return false;
    }
    tap();
    await offline.queue({ eventType: type, payload, ...(occurredAt ? { occurredAt } : {}) });
    return true;
  }

  // ---- Undo: cancel the newest event that can be removed cleanly ----
  const cancelled = new Set(
    displayEvents
      .filter((event) => event.eventType === 'CANCEL_EVENT')
      .map((event) => Number(event.payload.targetSequence)),
  );
  const nextSequence = (displayEvents.at(-1)?.sequence ?? 0) + 1;
  const canRemove = (sequence: number) => {
    try {
      rebuild(
        [
          ...displayEvents.map(asEngineEvent),
          {
            sequence: nextSequence,
            id: 'probe',
            commandId: 'probe',
            type: 'CANCEL_EVENT',
            version: 1,
            payload: { targetSequence: sequence },
            occurredAt: new Date().toISOString(),
          },
        ],
        settings ?? {},
      );
      return true;
    } catch {
      return false;
    }
  };
  const undoTarget = [...displayEvents]
    .reverse()
    .find(
      (event) =>
        !['CANCEL_EVENT', 'CORRECT_EVENT'].includes(event.eventType) &&
        !cancelled.has(event.sequence),
    );
  const undoable = undoTarget && canRemove(undoTarget.sequence) ? undoTarget : undefined;
  const describe = (event: ServerEvent) => {
    const label = EVENT_LABEL[event.eventType] ?? event.eventType.replaceAll('_', ' ');
    const p = event.payload;
    const who =
      (typeof p.playerId === 'string' && nameOf(p.playerId)) ||
      (typeof p.playerInId === 'string' && `${nameOf(p.playerInId)} on`) ||
      (p.side === 'HOME' || p.side === 'AWAY' ? teamShort(p.side) : '');
    return who ? `${label} · ${who}` : label;
  };

  // ---- Lineups ----
  const draft = drafts[lineupSide];
  const lineupLocked = Boolean(view?.lineups[lineupSide]) || view?.status !== 'CREATED';
  function toggleStarter(id: string) {
    setDrafts((current) => {
      const value = current[lineupSide];
      if (!value) return current;
      const has = value.starters.includes(id);
      const starters = has
        ? value.starters.filter((entry) => entry !== id)
        : value.starters.length >= playersPerSide
          ? value.starters
          : [...value.starters, id];
      return {
        ...current,
        [lineupSide]: {
          starters,
          goalkeeperId: starters.includes(value.goalkeeperId) ? value.goalkeeperId : '',
          captainId: starters.includes(value.captainId) ? value.captainId : '',
        },
      };
    });
  }
  async function confirmLineup(side: Side) {
    const value = drafts[side];
    if (!value) return;
    const roster = rosterOf(side);
    const ok = await command('CONFIRM_LINEUP', {
      side,
      starters: value.starters,
      substitutes: roster
        .map((entry) => entry.player.id)
        .filter((id) => !value.starters.includes(id))
        .slice(0, Math.max(0, (settings?.squadLimit ?? 23) - value.starters.length)),
      ...(value.goalkeeperId ? { goalkeeperId: value.goalkeeperId } : {}),
      ...(value.captainId ? { captainId: value.captainId } : {}),
    });
    if (ok && side === 'HOME' && !view?.lineups.AWAY) setLineupSide('AWAY');
    if (ok && view?.lineups[other(side)]) setTab('live');
  }

  // ---- Event sheets ----
  function open(kind: SheetKind, variant = '', side: Side | '' = '') {
    tap();
    setSheet({
      kind,
      side,
      player: '',
      related: '',
      variant,
      occurredAt: new Date().toISOString(),
      clock: view?.clock ?? '0:00',
    });
  }
  const patch = (value: Partial<Sheet>) =>
    setSheet((current) => (current ? { ...current, ...value } : current));
  const onPitch = (side: Side) =>
    (view?.lineups[side]?.starters ?? []).filter((id) => !sentOff.has(id));
  const bench = (side: Side) => view?.lineups[side]?.substitutes ?? [];
  const chip = (id: string, tag?: string) => ({
    id,
    name: nameOf(id),
    meta: [
      numberOf(id) !== null ? `#${numberOf(id)}` : '',
      view?.lineups.HOME?.goalkeeperId === id || view?.lineups.AWAY?.goalkeeperId === id
        ? 'GK'
        : '',
      (yellowCount[id] ?? 0) > 0 ? '🟨' : '',
    ]
      .filter(Boolean)
      .join(' · '),
    tag,
  });
  const subsUsed = (side: Side) =>
    view?.substitutions.filter((entry) => entry.side === side).length ?? 0;

  async function recordSheet() {
    if (!sheet || !sheet.side) return;
    const side = sheet.side;
    const at = sheet.occurredAt;
    let ok = false;
    switch (sheet.kind) {
      case 'goal': {
        if (!sheet.player) return;
        if (sheet.variant === 'OWN') {
          ok = await command('RECORD_OWN_GOAL', { side: other(side), playerId: sheet.player }, at);
        } else {
          const goalSequence = nextSequence;
          ok = await command(
            sheet.variant === 'PENALTY' ? 'RECORD_PENALTY_GOAL' : 'RECORD_GOAL',
            { side, playerId: sheet.player },
            at,
          );
          if (ok && sheet.related)
            await command('RECORD_ASSIST', { goalSequence, playerId: sheet.related }, at);
        }
        break;
      }
      case 'card': {
        if (!sheet.player) return;
        const type =
          sheet.variant === 'RED'
            ? 'GIVE_RED_CARD'
            : (yellowCount[sheet.player] ?? 0) > 0
              ? 'GIVE_SECOND_YELLOW'
              : 'GIVE_YELLOW_CARD';
        ok = await command(type, { side, playerId: sheet.player }, at);
        break;
      }
      case 'sub':
        if (!sheet.player || !sheet.related) return;
        ok = await command(
          'SUBSTITUTE_PLAYER',
          { side, playerOutId: sheet.player, playerInId: sheet.related },
          at,
        );
        break;
      case 'shot':
        ok = await command(
          'RECORD_SHOT',
          {
            side,
            outcome: sheet.variant || 'OFF_TARGET',
            ...(sheet.player ? { playerId: sheet.player } : {}),
          },
          at,
        );
        break;
      case 'corner':
        ok = await command('RECORD_CORNER', { side }, at);
        break;
      case 'foul':
      case 'offside':
        ok = await command(
          sheet.kind === 'foul' ? 'RECORD_FOUL' : 'RECORD_OFFSIDE',
          { side, ...(sheet.player ? { playerId: sheet.player } : {}) },
          at,
        );
        break;
      case 'missedPen':
        if (!sheet.player) return;
        ok = await command('RECORD_MISSED_PENALTY', { side, playerId: sheet.player }, at);
        break;
      case 'shootout':
        if (!sheet.player || !sheet.variant) return;
        ok = await command(
          'RECORD_SHOOTOUT_ATTEMPT',
          { side, playerId: sheet.player, scored: sheet.variant === 'SCORED' },
          at,
        );
        break;
    }
    if (ok) setSheet(null);
  }

  // ---- Derived display ----
  const goalsFor = (side: Side) =>
    (view?.goals ?? []).filter((goal) => goal.side === side && !cancelled.has(goal.sequence));
  const scorerLine = (side: Side) => {
    const byPlayer = new Map<string, string[]>();
    for (const goal of goalsFor(side)) {
      const id = goal.playerId ?? '';
      const tag =
        goal.type === 'RECORD_OWN_GOAL' ? ' OG' : goal.type === 'RECORD_PENALTY_GOAL' ? ' P' : '';
      byPlayer.set(id, [
        ...(byPlayer.get(id) ?? []),
        `${minuteText(goal.minute, goal.phase)}${tag}`,
      ]);
    }
    return [...byPlayer.entries()].map(([id, minutes]) => `${nameOf(id)} ${minutes.join(', ')}`);
  };
  const addedNow = active ? (view?.addedTime?.[phase] ?? 0) : 0;
  const shootout = view?.shootout;
  const showShootout = Boolean(shootout && (shootout.HOME.attempts || shootout.AWAY.attempts));
  const level = view ? view.score.HOME === view.score.AWAY : false;
  const resultText = view?.result
    ? view.result.abandoned
      ? 'Match abandoned'
      : view.result.draw
        ? 'Match drawn'
        : `${teamName(view.result.winner ?? 'HOME')} win${view.result.decidedBy === 'PENALTIES' ? ' on penalties' : view.result.decidedBy === 'EXTRA_TIME' ? ' after extra time' : ''}`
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

  // Primary period action for the current phase.
  type Step = { label: string; run: () => void; tone?: 'danger'; hint?: string };
  const steps: Step[] = [];
  const ask = (title: string, body: string, action: string, type: FootballEventType) => () =>
    setConfirm({ title, body, action, run: () => void command(type) });
  const scoreText = view
    ? `${teamShort('HOME')} ${view.score.HOME} – ${view.score.AWAY} ${teamShort('AWAY')}`
    : '';
  if (view) {
    const lineupsReady = Boolean(view.lineups.HOME && view.lineups.AWAY);
    if (phase === 'PRE_MATCH' && !lineupsReady)
      steps.push({
        label: 'Set the lineups',
        hint: `Pick ${playersPerSide} starters, the goalkeeper and captain for each team.`,
        run: () => setTab('lineups'),
      });
    else if (phase === 'PRE_MATCH')
      steps.push({
        label: 'Kick off',
        hint: 'Starts the match clock.',
        run: () => {
          void (async () => {
            if (view.status === 'CREATED' && (await command('START_MATCH')))
              await command('START_FIRST_HALF');
            else if (view.status === 'LIVE') await command('START_FIRST_HALF');
          })();
        },
      });
    if (phase === 'FIRST_HALF')
      steps.push({
        label: 'Half-time',
        tone: 'danger',
        run: ask(
          'End the first half?',
          `Half-time score: ${scoreText}.`,
          'Half-time',
          'END_FIRST_HALF',
        ),
      });
    if (phase === 'HALF_TIME')
      steps.push({ label: 'Start 2nd half', run: () => void command('START_SECOND_HALF') });
    if (phase === 'SECOND_HALF')
      steps.push({
        label: 'Full-time',
        tone: 'danger',
        run: ask('End the second half?', `Score: ${scoreText}.`, 'Full-time', 'END_SECOND_HALF'),
      });
    if (phase === 'EXTRA_TIME_FIRST')
      steps.push({
        label: 'End ET 1st half',
        tone: 'danger',
        run: ask(
          'End the first period of extra time?',
          scoreText,
          'End period',
          'END_EXTRA_TIME_FIRST',
        ),
      });
    if (phase === 'EXTRA_TIME_BREAK')
      steps.push({
        label: 'Start ET 2nd half',
        run: () => void command('START_EXTRA_TIME_SECOND'),
      });
    if (phase === 'EXTRA_TIME_SECOND')
      steps.push({
        label: 'End extra time',
        tone: 'danger',
        run: ask('End extra time?', scoreText, 'End extra time', 'END_EXTRA_TIME'),
      });
    if (phase === 'FULL_TIME') {
      if (
        level &&
        settings?.extraTimeEnabled &&
        !view.clockSegments.some((s) => s.phase === 'EXTRA_TIME_FIRST')
      )
        steps.push({ label: 'Extra time', run: () => void command('START_EXTRA_TIME') });
      if (level && settings?.penaltyShootoutEnabled)
        steps.push({
          label: 'Penalty shootout',
          run: () => void command('START_PENALTY_SHOOTOUT'),
        });
      steps.push({
        label: level ? 'Finish as a draw' : 'Finish match',
        run: () =>
          setConfirm({
            title: 'Finish the match?',
            body: `Final score ${teamShort('HOME')} ${view.score.HOME} – ${view.score.AWAY} ${teamShort('AWAY')}. The table updates straight away.`,
            action: 'Finish match',
            run: () => void command('COMPLETE_MATCH'),
          }),
      });
    }
    if (phase === 'SHOOTOUT' && shootout && shootout.HOME.scored !== shootout.AWAY.scored)
      steps.push({
        label: 'Finish match',
        run: () =>
          setConfirm({
            title: 'Finish the shootout?',
            body: `Penalties ${shootout.HOME.scored} – ${shootout.AWAY.scored}.`,
            action: 'Finish match',
            run: () => void command('COMPLETE_MATCH'),
          }),
      });
  }

  // ---- Screens ----
  const board = view ? (
    <section className="fs-board" aria-label="Score">
      <div className="fs-board__phase">
        <span className={view.clockRunning ? 'is-live' : undefined}>{PHASE_LABEL[phase]}</span>
      </div>
      <div className="fs-board__row">
        {(['HOME', 'AWAY'] as const).map((side) => (
          <div key={side} className={`fs-board__team fs-board__team--${side.toLowerCase()}`}>
            <span className="fs-crest" style={{ background: teamColor(side) }} aria-hidden="true">
              {teamShort(side).slice(0, 3)}
            </span>
            <strong>{teamName(side)}</strong>
            {stats(side).redCards ? (
              <span className="fs-board__reds" aria-label={`${stats(side).redCards} red cards`}>
                {Array.from({ length: stats(side).redCards }, (_, index) => (
                  <i key={index} />
                ))}
              </span>
            ) : null}
          </div>
        ))}
        <div className="fs-board__score">
          <b>{view.score.HOME}</b>
          <span>–</span>
          <b>{view.score.AWAY}</b>
        </div>
      </div>
      <div className="fs-board__clock">
        <strong>
          {['PRE_MATCH', 'COMPLETED', 'ABANDONED'].includes(phase) && !view.clockSeconds
            ? '00:00'
            : view.clock.padStart(5, '0')}
        </strong>
        {addedNow ? <em>+{addedNow}</em> : null}
        {showShootout && shootout ? (
          <small>
            Pens {shootout.HOME.scored} – {shootout.AWAY.scored}
          </small>
        ) : null}
      </div>
      <div className="fs-board__scorers">
        {(['HOME', 'AWAY'] as const).map((side) => (
          <ul key={side}>
            {scorerLine(side).map((line) => (
              <li key={line}>⚽ {line}</li>
            ))}
          </ul>
        ))}
      </div>
      {resultText ? <p className="fs-board__result">{resultText}</p> : null}
    </section>
  ) : null;

  const controls = view ? (
    <section className="fs-controls" aria-label="Match control">
      {steps.length ? (
        <div className="fs-steps">
          {steps.map((step, index) => (
            <Button
              key={step.label}
              variant={
                step.tone === 'danger' || (index === steps.length - 1 && steps.length > 1)
                  ? 'outline'
                  : 'primary'
              }
              disabled={blocked}
              onClick={step.run}
            >
              {step.label}
            </Button>
          ))}
          {steps[0]?.hint ? <small>{steps[0].hint}</small> : null}
        </div>
      ) : null}
      {active ? (
        <div className="fs-clockbar">
          <Button
            variant="outline"
            disabled={blocked}
            onClick={() => void command(view.clockRunning ? 'PAUSE_CLOCK' : 'RESUME_CLOCK')}
          >
            {view.clockRunning ? 'Ⅱ Pause clock' : '▶ Resume clock'}
          </Button>
          <div className="fs-added" role="group" aria-label="Added time">
            <span>Added</span>
            {[1, 2, 3, 4, 5].map((minutes) => (
              <button
                key={minutes}
                type="button"
                aria-pressed={addedNow === minutes}
                disabled={blocked}
                onClick={() => void command('SET_ADDED_TIME', { minutes })}
              >
                +{minutes}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  ) : null;

  const pad =
    view && !['PRE_MATCH', 'COMPLETED', 'ABANDONED'].includes(phase) ? (
      phase === 'SHOOTOUT' ? (
        <section className="cs-pad fs-pad" aria-label="Penalty shootout">
          <div className="fs-shootout">
            {(['HOME', 'AWAY'] as const).map((side) => (
              <div key={side}>
                <strong>{teamShort(side)}</strong>
                <span className="fs-shootout__kicks">
                  {(view.timeline ?? [])
                    .filter(
                      (entry) => entry.type === 'RECORD_SHOOTOUT_ATTEMPT' && entry.side === side,
                    )
                    .map((entry) => (
                      <i
                        key={entry.sequence}
                        className={entry.payload.scored ? 'is-scored' : 'is-missed'}
                      />
                    ))}
                </span>
                <b>{shootout?.[side].scored ?? 0}</b>
              </div>
            ))}
          </div>
          <div className="fs-pad__grid fs-pad__grid--two">
            {(['HOME', 'AWAY'] as const).map((side) => (
              <button
                key={side}
                type="button"
                className="cs-key fs-key fs-key--goal"
                disabled={blocked}
                onClick={() => open('shootout', '', side)}
              >
                {teamShort(side)}
                <small>penalty kick</small>
              </button>
            ))}
          </div>
        </section>
      ) : (
        <section className="cs-pad fs-pad" aria-label="Record match event">
          <div className="fs-pad__grid">
            <button
              type="button"
              className="cs-key fs-key fs-key--goal fs-key--wide"
              disabled={blocked || !active}
              onClick={() => open('goal', 'GOAL')}
            >
              ⚽ GOAL
            </button>
            <button
              type="button"
              className="cs-key fs-key fs-key--yellow"
              disabled={blocked || !active}
              onClick={() => open('card', 'YELLOW')}
            >
              <i className="fs-card fs-card--y" aria-hidden="true" />
              <small>yellow</small>
            </button>
            <button
              type="button"
              className="cs-key fs-key fs-key--red"
              disabled={blocked || !active}
              onClick={() => open('card', 'RED')}
            >
              <i className="fs-card fs-card--r" aria-hidden="true" />
              <small>red</small>
            </button>
            <button
              type="button"
              className="cs-key fs-key"
              disabled={blocked || !active}
              onClick={() => open('sub')}
            >
              ⇄<small>sub</small>
            </button>
            <button
              type="button"
              className="cs-key fs-key"
              disabled={blocked || !active}
              onClick={() => open('shot', 'ON_TARGET')}
            >
              ◎<small>shot</small>
            </button>
            <button
              type="button"
              className="cs-key fs-key"
              disabled={blocked || !active}
              onClick={() => open('corner')}
            >
              ⚑<small>corner</small>
            </button>
            <button
              type="button"
              className="cs-key fs-key"
              disabled={blocked || !active}
              onClick={() => open('foul')}
            >
              ✋<small>foul</small>
            </button>
            <button
              type="button"
              className="cs-key fs-key fs-key--wide"
              disabled={blocked || !active}
              onClick={() => open('offside')}
            >
              ⚐<small>offside</small>
            </button>
            <button
              type="button"
              className="cs-key fs-key fs-key--wide"
              disabled={blocked || !active}
              onClick={() => open('missedPen')}
            >
              ✕<small>pen miss</small>
            </button>
          </div>
          <div className="cs-pad__bar">
            <Button
              variant="outline"
              disabled={blocked || !undoable}
              onClick={() =>
                undoable &&
                setConfirm({
                  title: 'Undo last action?',
                  body: describe(undoable),
                  action: 'Undo',
                  danger: true,
                  run: () => void command('CANCEL_EVENT', { targetSequence: undoable.sequence }),
                })
              }
            >
              ↶ Undo
            </Button>
            <span className="cs-pad__last" aria-live="polite">
              {undoTarget ? describe(undoTarget) : 'Tap an event the moment it happens.'}
            </span>
          </div>
        </section>
      )
    ) : null;

  const statRows: Array<[string, keyof TeamStats | 'goals']> = [
    ['Goals', 'goals'],
    ['Shots', 'shots'],
    ['On target', 'shotsOnTarget'],
    ['Corners', 'corners'],
    ['Fouls', 'fouls'],
    ['Offsides', 'offsides'],
    ['Saves', 'saves'],
    ['Yellow cards', 'yellowCards'],
    ['Red cards', 'redCards'],
  ];
  const statsPanel = view ? (
    <Panel title="Match stats" subtitle={`${teamShort('HOME')} vs ${teamShort('AWAY')}`}>
      <div className="fs-stats">
        {statRows.map(([label, key]) => {
          const home = key === 'goals' ? view.score.HOME : stats('HOME')[key];
          const away = key === 'goals' ? view.score.AWAY : stats('AWAY')[key];
          const total = home + away;
          return (
            <div key={key} className="fs-stat">
              <b>{home}</b>
              <span>{label}</span>
              <b>{away}</b>
              <div className="fs-stat__bar" aria-hidden="true">
                <i
                  style={{
                    width: `${total ? (home / total) * 100 : 50}%`,
                    background: teamColor('HOME'),
                  }}
                />
                <i
                  style={{
                    width: `${total ? (away / total) * 100 : 50}%`,
                    background: teamColor('AWAY'),
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </Panel>
  ) : null;

  const timelineRows = [...(view?.timeline ?? [])].reverse();
  let running = { HOME: 0, AWAY: 0 };
  const scoreAt = new Map<number, string>();
  for (const entry of view?.timeline ?? []) {
    if (
      ['RECORD_GOAL', 'RECORD_OWN_GOAL', 'RECORD_PENALTY_GOAL'].includes(entry.type) &&
      entry.side
    )
      running = { ...running, [entry.side]: running[entry.side] + 1 };
    scoreAt.set(entry.sequence, `${running.HOME}–${running.AWAY}`);
  }
  const timeline = (
    <Panel title="Match timeline" subtitle="Newest first. Tap Remove to delete a wrong entry.">
      {timelineRows.length ? (
        <ol className="fs-timeline">
          {timelineRows.map((entry) => {
            const goal = ['RECORD_GOAL', 'RECORD_OWN_GOAL', 'RECORD_PENALTY_GOAL'].includes(
              entry.type,
            );
            const card = entry.type.includes('YELLOW') || entry.type === 'GIVE_RED_CARD';
            const sub = entry.type === 'SUBSTITUTE_PLAYER';
            const removable = canRemove(entry.sequence);
            return (
              <li
                key={entry.sequence}
                className={`fs-timeline__row is-${entry.side?.toLowerCase() ?? 'match'}`}
              >
                <time>{minuteText(entry.minute, entry.phase)}</time>
                <span
                  className={`fs-icon ${goal ? 'fs-icon--goal' : card ? (entry.type === 'GIVE_YELLOW_CARD' ? 'fs-icon--yellow' : 'fs-icon--red') : sub ? 'fs-icon--sub' : ''}`}
                  aria-hidden="true"
                >
                  {goal ? '⚽' : sub ? '⇄' : card ? '' : '•'}
                </span>
                <span className="fs-timeline__copy">
                  <strong>
                    {sub
                      ? `${nameOf(entry.relatedPlayerId)} ↑  ${nameOf(entry.playerId)} ↓`
                      : entry.type === 'RECORD_SHOOTOUT_ATTEMPT'
                        ? `${nameOf(entry.playerId)} · ${entry.payload.scored ? 'scored' : 'missed'}`
                        : nameOf(entry.playerId) || EVENT_LABEL[entry.type]}
                  </strong>
                  <small>
                    {EVENT_LABEL[entry.type]}
                    {entry.side ? ` · ${teamShort(entry.side)}` : ''}
                    {goal && entry.relatedPlayerId
                      ? ` · assist ${nameOf(entry.relatedPlayerId)}`
                      : ''}
                  </small>
                </span>
                {goal ? <b className="fs-timeline__score">{scoreAt.get(entry.sequence)}</b> : null}
                {removable ? (
                  <button
                    type="button"
                    className="fs-remove"
                    disabled={blocked}
                    onClick={() =>
                      setConfirm({
                        title: 'Remove this entry?',
                        body: `${EVENT_LABEL[entry.type]} ${nameOf(entry.playerId)} (${minuteText(entry.minute, entry.phase)}). The score and stats are recalculated.`,
                        action: 'Remove',
                        danger: true,
                        run: () => void command('CANCEL_EVENT', { targetSequence: entry.sequence }),
                      })
                    }
                  >
                    Remove
                  </button>
                ) : null}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="cs-empty">Goals, cards and substitutions appear here.</p>
      )}
    </Panel>
  );

  const players = (['HOME', 'AWAY'] as const).flatMap((side) =>
    (view?.lineups[side] ? [...view.lineups[side].starters, ...view.lineups[side].substitutes] : [])
      .map((id) => {
        const goals = (view?.goals ?? []).filter(
          (goal) => goal.playerId === id && goal.type !== 'RECORD_OWN_GOAL',
        ).length;
        const assists = (view?.goals ?? []).filter((goal) => goal.relatedPlayerId === id).length;
        const yellow = (view?.cards ?? []).filter(
          (c) => c.playerId === id && c.type === 'GIVE_YELLOW_CARD',
        ).length;
        const red = sentOff.has(id) ? 1 : 0;
        return { id, side, goals, assists, yellow, red };
      })
      .filter((row) => row.goals || row.assists || row.yellow || row.red),
  );
  const playersPanel = players.length ? (
    <Panel title="Player contributions">
      <table className="cs-table">
        <thead>
          <tr>
            <th>Player</th>
            <th>G</th>
            <th>A</th>
            <th>YC</th>
            <th>RC</th>
          </tr>
        </thead>
        <tbody>
          {players
            .sort((a, b) => b.goals - a.goals || b.assists - a.assists)
            .map((row) => (
              <tr key={row.id}>
                <th scope="row">
                  {playerLabel(row.id)} <small className="cs-muted">{teamShort(row.side)}</small>
                </th>
                <td>
                  <b>{row.goals || '—'}</b>
                </td>
                <td>{row.assists || '—'}</td>
                <td>{row.yellow || '—'}</td>
                <td>{row.red || '—'}</td>
              </tr>
            ))}
        </tbody>
      </table>
    </Panel>
  ) : null;

  const confirmed = view?.lineups[lineupSide];
  const lineups = (
    <div className="cs-stack">
      <Segmented
        label="Team"
        value={lineupSide}
        onChange={setLineupSide}
        options={(['HOME', 'AWAY'] as const).map((side) => ({
          value: side,
          label: (
            <>
              {teamName(side)} {view?.lineups[side] ? '✓' : ''}
            </>
          ),
        }))}
      />
      {confirmed ? (
        <Panel
          tone="success"
          title={`${teamName(lineupSide)} lineup`}
          subtitle={`${confirmed.starters.length} starters · ${confirmed.substitutes.length} on the bench · subs used ${subsUsed(lineupSide)}/${settings?.substitutionLimit ?? 0}`}
        >
          <ol className="fs-lineup">
            {confirmed.starters.map((id) => (
              <li key={id} className={sentOff.has(id) ? 'is-off' : undefined}>
                <span className="fs-number">{numberOf(id) ?? '–'}</span>
                <strong>{nameOf(id)}</strong>
                {confirmed.goalkeeperId === id ? <em>GK</em> : null}
                {confirmed.captainId === id ? <em className="is-captain">C</em> : null}
                {(yellowCount[id] ?? 0) > 0 ? <i className="fs-card fs-card--y" /> : null}
                {sentOff.has(id) ? <i className="fs-card fs-card--r" /> : null}
              </li>
            ))}
          </ol>
          {confirmed.substitutes.length ? (
            <>
              <h3 className="fs-subhead">Bench</h3>
              <ol className="fs-lineup fs-lineup--bench">
                {confirmed.substitutes.map((id) => (
                  <li key={id}>
                    <span className="fs-number">{numberOf(id) ?? '–'}</span>
                    <strong>{nameOf(id)}</strong>
                  </li>
                ))}
              </ol>
            </>
          ) : null}
        </Panel>
      ) : draft ? (
        <Panel
          title={`${teamName(lineupSide)}: starting ${playersPerSide}`}
          subtitle={
            lineupLocked
              ? 'Lineups can only be set before kick-off.'
              : `Tap players to pick the starters (${draft.starters.length}/${playersPerSide}). Everyone else goes on the bench.`
          }
        >
          {rosterOf(lineupSide).length < playersPerSide ? (
            <p className="cs-warning">
              {teamName(lineupSide)} has only {rosterOf(lineupSide).length} players. Add players on
              the team page first.
            </p>
          ) : null}
          <PlayerChips
            players={rosterOf(lineupSide).map((entry) => ({
              id: entry.player.id,
              name: entry.player.displayName,
              meta: [
                jerseyOf(entry) !== null ? `#${jerseyOf(entry)}` : '',
                entry.roleLabel || entry.player.footballPosition || '',
              ]
                .filter(Boolean)
                .join(' · ')
                .replaceAll('_', ' ')
                .toLowerCase(),
              disabled:
                lineupLocked ||
                (!draft.starters.includes(entry.player.id) &&
                  draft.starters.length >= playersPerSide),
            }))}
            selected={draft.starters}
            labels={draft.starters.map(() => 'Starting')}
            onSelect={toggleStarter}
          />
          {draft.starters.length ? (
            <>
              <h3 className="fs-subhead">Goalkeeper</h3>
              <div className="cs-options cs-options--grid">
                {draft.starters.map((id) => (
                  <button
                    key={id}
                    type="button"
                    className="cs-option"
                    aria-pressed={draft.goalkeeperId === id}
                    disabled={lineupLocked}
                    onClick={() =>
                      setDrafts((current) => ({
                        ...current,
                        [lineupSide]: { ...draft, goalkeeperId: id },
                      }))
                    }
                  >
                    {playerLabel(id)}
                  </button>
                ))}
              </div>
              <h3 className="fs-subhead">Captain</h3>
              <div className="cs-options cs-options--grid">
                {draft.starters.map((id) => (
                  <button
                    key={id}
                    type="button"
                    className="cs-option"
                    aria-pressed={draft.captainId === id}
                    disabled={lineupLocked}
                    onClick={() =>
                      setDrafts((current) => ({
                        ...current,
                        [lineupSide]: { ...draft, captainId: id },
                      }))
                    }
                  >
                    {playerLabel(id)}
                  </button>
                ))}
              </div>
            </>
          ) : null}
          <div className="cs-cta">
            <Button
              disabled={
                blocked ||
                lineupLocked ||
                draft.starters.length !== playersPerSide ||
                !draft.goalkeeperId
              }
              onClick={() => void confirmLineup(lineupSide)}
            >
              {draft.starters.length !== playersPerSide
                ? `Pick ${playersPerSide - draft.starters.length} more`
                : !draft.goalkeeperId
                  ? 'Choose the goalkeeper'
                  : `Confirm ${teamShort(lineupSide)} lineup`}
            </Button>
          </div>
        </Panel>
      ) : null}
    </div>
  );

  const syncTab = (
    <Panel title="Sync & safety" subtitle={status}>
      <div className="fs-sync">
        <span>
          {offline.leaseOwned ? 'This phone is the scorer' : 'Read-only: another tab is scoring'}
        </span>
        <span>
          {events.length} saved · {offline.pending.length} waiting to upload
        </span>
      </div>
      {offline.conflictError ? <p className="cs-warning">{offline.conflictError}</p> : null}
      <div className="cs-cta">
        <Button
          variant="outline"
          disabled={!offline.pending.length || offline.syncing || offline.hasConflict}
          onClick={() => void offline.synchronize()}
        >
          Upload now
        </Button>
        <Button variant="outline" disabled={busy} onClick={() => void load()}>
          Reload from server
        </Button>
        <Button
          variant="outline"
          disabled={!offline.pending.length}
          onClick={offline.exportRecovery}
        >
          Export backup
        </Button>
        {offline.hasConflict ? (
          <Button variant="danger" onClick={() => void offline.discardConflicts()}>
            Discard rejected action
          </Button>
        ) : null}
        {view && !['COMPLETED', 'ABANDONED'].includes(view.phase) ? (
          <Button
            variant="danger"
            disabled={blocked}
            onClick={() =>
              setConfirm({
                title: 'Abandon this match?',
                body: 'Use this only if the match cannot be finished (weather, crowd trouble). It will not count in the table.',
                action: 'Abandon match',
                danger: true,
                run: () => void command('ABANDON_MATCH'),
              })
            }
          >
            Abandon match
          </Button>
        ) : null}
      </div>
    </Panel>
  );

  const liveTab = (
    <div className="cs-score-layout">
      <div className="cs-score-layout__main">
        {board}
        {controls}
        {pad}
        {offline.hasConflict ? (
          <p className="cs-warning">
            {offline.conflictError ?? 'An action was rejected.'}{' '}
            <button type="button" className="cs-link" onClick={() => setTab('sync')}>
              Review
            </button>
          </p>
        ) : null}
      </div>
      <div className="cs-score-layout__side">
        {statsPanel}
        {playersPanel}
      </div>
    </div>
  );

  // ---- Sheet content ----
  const sheetSide = sheet?.side || '';
  const sheetTitle: Record<SheetKind, string> = {
    goal: 'Goal',
    card: sheet?.variant === 'RED' ? 'Red card' : 'Yellow card',
    sub: 'Substitution',
    shot: 'Shot',
    corner: 'Corner',
    foul: 'Foul',
    offside: 'Offside',
    missedPen: 'Missed penalty',
    shootout: 'Penalty kick',
  };
  const needsPlayer = sheet
    ? ['goal', 'card', 'sub', 'missedPen', 'shootout'].includes(sheet.kind)
    : false;
  const sheetReady = Boolean(
    sheet &&
    sheetSide &&
    (!needsPlayer || sheet.player) &&
    (sheet.kind !== 'sub' || sheet.related) &&
    (sheet.kind !== 'shootout' || sheet.variant),
  );
  const pickerPlayers = (() => {
    if (!sheet || !sheetSide) return [];
    if (sheet.kind === 'goal' && sheet.variant === 'OWN') return onPitch(other(sheetSide));
    if (sheet.kind === 'shootout')
      return [...(view?.lineups[sheetSide]?.starters ?? [])].filter((id) => !sentOff.has(id));
    return onPitch(sheetSide);
  })();

  return (
    <ScorerShell
      matchLabel={
        selection?.label ||
        (match ? `${teamShort('HOME')} vs ${teamShort('AWAY')}` : 'Football scorer')
      }
      status={syncChip}
      navigation={false}
    >
      {!match || !view ? (
        <Panel
          title="Football match"
          subtitle={busy ? 'Loading match…' : status}
          actions={
            <Button variant="outline" disabled={busy} onClick={() => void load()}>
              Reload
            </Button>
          }
        >
          {selection ? null : (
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
            </div>
          )}
        </Panel>
      ) : (
        <>
          <nav className="cs-tabs" aria-label="Scorer sections">
            {(
              [
                ['live', 'Live'],
                ['lineups', view.lineups.HOME && view.lineups.AWAY ? 'Lineups' : 'Lineups •'],
                ['timeline', 'Timeline'],
                ['stats', 'Stats'],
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
          {tab === 'live' ? (
            liveTab
          ) : tab === 'lineups' ? (
            lineups
          ) : tab === 'timeline' ? (
            timeline
          ) : tab === 'stats' ? (
            <div className="cs-stack">
              {statsPanel}
              {playersPanel}
            </div>
          ) : (
            syncTab
          )}
        </>
      )}

      <AlertDialog
        open={Boolean(sheet)}
        title={sheet ? `${sheetTitle[sheet.kind]} · ${sheet.clock}` : ''}
        onOpenChange={(value) => {
          if (!value) setSheet(null);
        }}
      >
        {sheet ? (
          <div className="fs-sheet">
            <h3>
              {sheet.kind === 'goal'
                ? 'Goal for'
                : sheet.kind === 'shootout'
                  ? 'Kicking team'
                  : 'Team'}
            </h3>
            <div className="fs-teams">
              {(['HOME', 'AWAY'] as const).map((side) => (
                <button
                  key={side}
                  type="button"
                  aria-pressed={sheetSide === side}
                  style={{ '--team': teamColor(side) } as React.CSSProperties}
                  onClick={() => patch({ side, player: '', related: '' })}
                >
                  <span className="fs-crest" style={{ background: teamColor(side) }}>
                    {teamShort(side).slice(0, 3)}
                  </span>
                  {teamName(side)}
                </button>
              ))}
            </div>

            {sheet.kind === 'goal' ? (
              <Segmented
                label="Goal type"
                value={sheet.variant}
                onChange={(variant) => patch({ variant, player: '', related: '' })}
                options={[
                  { value: 'GOAL', label: 'Open play' },
                  { value: 'PENALTY', label: 'Penalty' },
                  { value: 'OWN', label: 'Own goal' },
                ]}
              />
            ) : null}
            {sheet.kind === 'card' ? (
              <Segmented
                label="Card"
                value={sheet.variant}
                onChange={(variant) => patch({ variant })}
                options={[
                  { value: 'YELLOW', label: 'Yellow' },
                  { value: 'RED', label: 'Straight red' },
                ]}
              />
            ) : null}
            {sheet.kind === 'shot' ? (
              <Segmented
                label="Shot outcome"
                value={sheet.variant}
                onChange={(variant) => patch({ variant })}
                options={SHOT_OUTCOMES.map((option) => ({ ...option }))}
              />
            ) : null}

            {sheetSide && sheet.kind !== 'corner' ? (
              <>
                <h3>
                  {sheet.kind === 'goal'
                    ? sheet.variant === 'OWN'
                      ? `Own goal by (${teamShort(other(sheetSide))})`
                      : 'Scorer'
                    : sheet.kind === 'sub'
                      ? 'Player off'
                      : sheet.kind === 'shootout'
                        ? 'Penalty taker'
                        : 'Player'}{' '}
                  {needsPlayer ? null : <small>optional</small>}
                </h3>
                <PlayerChips
                  players={(sheet.player ? [sheet.player] : pickerPlayers).map((id) =>
                    chip(
                      id,
                      sheet.kind === 'card' &&
                        (yellowCount[id] ?? 0) > 0 &&
                        sheet.variant === 'YELLOW'
                        ? '2nd yellow'
                        : undefined,
                    ),
                  )}
                  selected={sheet.player ? [sheet.player] : []}
                  labels={[sheet.kind === 'sub' ? 'Off' : 'Selected']}
                  onSelect={(id) => patch({ player: sheet.player === id ? '' : id })}
                />
              </>
            ) : null}

            {sheet.kind === 'goal' && sheet.variant !== 'OWN' && sheet.player && sheetSide ? (
              <>
                <h3>
                  Assist <small>optional</small>
                </h3>
                <PlayerChips
                  players={(sheet.related ? [sheet.related] : onPitch(sheetSide))
                    .filter((id) => id !== sheet.player)
                    .map((id) => chip(id))}
                  selected={sheet.related ? [sheet.related] : []}
                  labels={['Assist']}
                  empty="No team-mates on the pitch."
                  onSelect={(id) => patch({ related: sheet.related === id ? '' : id })}
                />
              </>
            ) : null}

            {sheet.kind === 'sub' && sheetSide ? (
              <>
                <h3>
                  Player on{' '}
                  <small>
                    {subsUsed(sheetSide)}/{settings?.substitutionLimit ?? 0} used
                  </small>
                </h3>
                <PlayerChips
                  players={(sheet.related ? [sheet.related] : bench(sheetSide)).map((id) =>
                    chip(id),
                  )}
                  selected={sheet.related ? [sheet.related] : []}
                  labels={['On']}
                  empty="No substitutes left on the bench."
                  onSelect={(id) => patch({ related: sheet.related === id ? '' : id })}
                />
              </>
            ) : null}

            {sheet.kind === 'card' &&
            sheet.player &&
            sheet.variant === 'YELLOW' &&
            (yellowCount[sheet.player] ?? 0) > 0 ? (
              <p className="cs-warning">Second yellow: {nameOf(sheet.player)} will be sent off.</p>
            ) : null}
          </div>
        ) : null}
        <div className="cs-cta">
          {sheet?.kind === 'shootout' ? (
            <>
              <Button
                disabled={blocked || !sheetSide || !sheet.player}
                onClick={() => {
                  void (async () => {
                    if (!sheet || !sheetSide) return;
                    if (
                      await command(
                        'RECORD_SHOOTOUT_ATTEMPT',
                        {
                          side: sheetSide,
                          playerId: sheet.player,
                          scored: true,
                        },
                        sheet.occurredAt,
                      )
                    )
                      setSheet(null);
                  })();
                }}
              >
                Scored
              </Button>
              <Button
                variant="danger"
                disabled={blocked || !sheetSide || !sheet.player}
                onClick={() => {
                  void (async () => {
                    if (!sheet || !sheetSide) return;
                    if (
                      await command(
                        'RECORD_SHOOTOUT_ATTEMPT',
                        {
                          side: sheetSide,
                          playerId: sheet.player,
                          scored: false,
                        },
                        sheet.occurredAt,
                      )
                    )
                      setSheet(null);
                  })();
                }}
              >
                Missed / saved
              </Button>
            </>
          ) : (
            <Button
              variant={sheet?.kind === 'card' && sheet.variant === 'RED' ? 'danger' : 'primary'}
              disabled={blocked || !sheetReady}
              onClick={() => void recordSheet()}
            >
              {!sheetSide
                ? 'Choose the team'
                : needsPlayer && !sheet?.player
                  ? sheet?.kind === 'sub'
                    ? 'Choose the player going off'
                    : 'Choose the player'
                  : sheet?.kind === 'sub' && !sheet.related
                    ? 'Choose the player coming on'
                    : `Record ${sheet ? sheetTitle[sheet.kind].toLowerCase() : ''}`}
            </Button>
          )}
          <Button variant="outline" onClick={() => setSheet(null)}>
            Cancel
          </Button>
        </div>
      </AlertDialog>

      <AlertDialog
        open={Boolean(confirm)}
        title={confirm?.title ?? ''}
        onOpenChange={(value) => {
          if (!value) setConfirm(null);
        }}
      >
        <p>{confirm?.body}</p>
        <div className="cs-cta">
          <Button
            variant={confirm?.danger ? 'danger' : 'primary'}
            onClick={() => {
              confirm?.run();
              setConfirm(null);
            }}
          >
            {confirm?.action}
          </Button>
          <Button variant="outline" onClick={() => setConfirm(null)}>
            Cancel
          </Button>
        </div>
      </AlertDialog>
    </ScorerShell>
  );
}
