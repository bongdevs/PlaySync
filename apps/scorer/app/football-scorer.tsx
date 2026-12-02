'use client';

import { AlertDialog, Badge, Button, Card, ScorerShell } from '@playsync/ui';
import {
  project,
  rebuild,
  type FootballEvent,
  type FootballEventType,
} from '@playsync/football-engine';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest } from './api-client';
import { loadOfflineSnapshot, saveOfflineSnapshot } from './offline-queue';
import { useOfflineScoring } from './use-offline-scoring';
import type { ScorerSelection } from './scorer-selection';

type ServerEvent = {
  id: string;
  commandId: string;
  sequence: number;
  eventType: FootballEventType;
  eventVersion: number;
  payload: Record<string, unknown>;
  occurredAt: string;
};
type Player = { id: string; displayName: string };
type Roster = { teamId: string; player: Player };
type FootballSummary = {
  settings: Record<string, unknown>;
  matches: Array<{
    id: string;
    participants: Array<{ side: 'HOME' | 'AWAY'; teamId: string; team: { name: string } }>;
  }>;
  roster: Roster[];
};
type PendingFootballAction = {
  type: FootballEventType | 'CORRECT_LAST_GOAL';
  occurredAt: string;
  clock: string;
  extra?: Record<string, unknown>;
};

const eventShortLabels: Partial<Record<FootballEventType, string>> = {
  RECORD_GOAL: 'Goal',
  RECORD_OWN_GOAL: 'Own goal',
  RECORD_PENALTY_GOAL: 'Penalty goal',
  RECORD_MISSED_PENALTY: 'Missed penalty',
  RECORD_ASSIST: 'Assist',
  GIVE_YELLOW_CARD: 'Yellow card',
  GIVE_SECOND_YELLOW: 'Second yellow',
  GIVE_RED_CARD: 'Red card',
  SUBSTITUTE_PLAYER: 'Substitution',
  RECORD_SHOOTOUT_ATTEMPT: 'Shootout attempt',
};

function eventVisual(type: FootballEventType) {
  if (['RECORD_GOAL', 'RECORD_PENALTY_GOAL'].includes(type)) return { icon: 'G', tone: 'goal' };
  if (type === 'RECORD_OWN_GOAL') return { icon: 'OG', tone: 'goal' };
  if (type === 'RECORD_MISSED_PENALTY') return { icon: '×', tone: 'neutral' };
  if (type === 'GIVE_YELLOW_CARD') return { icon: '', tone: 'yellow' };
  if (['GIVE_SECOND_YELLOW', 'GIVE_RED_CARD'].includes(type)) return { icon: '', tone: 'red' };
  if (type === 'SUBSTITUTE_PLAYER') return { icon: '↔', tone: 'substitution' };
  if (type === 'RECORD_SHOOTOUT_ATTEMPT') return { icon: 'P', tone: 'neutral' };
  return { icon: '•', tone: 'neutral' };
}

function teamInitials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}
const footballActionLabels: Partial<Record<FootballEventType | 'CORRECT_LAST_GOAL', string>> = {
  RECORD_GOAL: 'Record goal',
  RECORD_OWN_GOAL: 'Record own goal',
  RECORD_PENALTY_GOAL: 'Record penalty goal',
  RECORD_MISSED_PENALTY: 'Record missed penalty',
  GIVE_YELLOW_CARD: 'Give yellow card',
  GIVE_SECOND_YELLOW: 'Give second yellow',
  GIVE_RED_CARD: 'Give red card',
  SUBSTITUTE_PLAYER: 'Record substitution',
  RECORD_ASSIST: 'Add assist to last goal',
  RECORD_SHOOTOUT_ATTEMPT: 'Record shootout attempt',
  CORRECT_LAST_GOAL: 'Correct last event as goal',
};

const KEY = 'playsync.football-scorer.session';
const asEngineEvent = (event: ServerEvent): FootballEvent => ({
  sequence: event.sequence,
  id: event.id,
  commandId: event.commandId,
  type: event.eventType,
  version: event.eventVersion,
  payload: event.payload,
  occurredAt: event.occurredAt,
});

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
  const [selectedSide, setSelectedSide] = useState<'HOME' | 'AWAY'>('HOME');
  const [selectedPlayer, setSelectedPlayer] = useState('');
  const [relatedPlayer, setRelatedPlayer] = useState('');
  const [pendingAction, setPendingAction] = useState<PendingFootballAction | null>(null);
  const [addedTime, setAddedTime] = useState('0');
  const [status, setStatus] = useState('Load a football match to begin.');
  const [busy, setBusy] = useState(false);
  const [baselineReady, setBaselineReady] = useState(false);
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
    return () => window.clearInterval(timer);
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
      setStatus('Authoritative football state loaded.');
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
        setStatus('Offline. Showing the last server-confirmed football state.');
        return cached.events.at(-1)?.sequence ?? 0;
      } else {
        setStatus(error instanceof Error ? error.message : 'Unable to load football match.');
      }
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
  const match = summary?.matches.find((entry) => entry.id === matchId);
  const sideTeamId = match?.participants.find((entry) => entry.side === selectedSide)?.teamId;
  const players =
    summary?.roster.filter((entry) => entry.teamId === sideTeamId).map((entry) => entry.player) ??
    [];
  const state = useMemo(() => {
    try {
      return rebuild(displayEvents.map(asEngineEvent), summary?.settings ?? {});
    } catch {
      return null;
    }
  }, [displayEvents, summary]);
  const view = state ? project(state, Date.now()) : null;
  const homeLineupConfirmed = Boolean(view?.lineups.HOME);
  const awayLineupConfirmed = Boolean(view?.lineups.AWAY);
  const activePeriod = Boolean(
    view &&
    ['FIRST_HALF', 'SECOND_HALF', 'EXTRA_TIME_FIRST', 'EXTRA_TIME_SECOND'].includes(view.phase),
  );
  const actionBlocked =
    busy || offline.syncing || offline.hasConflict || !baselineReady || !offline.leaseOwned;
  const homeTeam = match?.participants.find((entry) => entry.side === 'HOME')?.team;
  const awayTeam = match?.participants.find((entry) => entry.side === 'AWAY')?.team;
  const hasEvent = (type: FootballEventType) =>
    displayEvents.some((event) => event.eventType === type);
  const playerNames = new Map(
    (summary?.roster ?? []).map((entry) => [entry.player.id, entry.player.displayName]),
  );
  const scoreBySequence = new Map<number, string>();
  let timelineHomeScore = 0;
  let timelineAwayScore = 0;
  for (const entry of view?.timeline ?? []) {
    if (
      ['RECORD_GOAL', 'RECORD_OWN_GOAL', 'RECORD_PENALTY_GOAL'].includes(entry.type) &&
      entry.side
    ) {
      if (entry.side === 'HOME') timelineHomeScore += 1;
      else timelineAwayScore += 1;
    }
    scoreBySequence.set(entry.sequence, `${timelineHomeScore}–${timelineAwayScore}`);
  }
  const timelineEntries = [...(view?.timeline ?? [])].reverse();
  const totalCards = view?.cards.length ?? 0;
  const totalSubstitutions = view?.substitutions.length ?? 0;
  const totalPenalties = state?.penalties.length ?? 0;
  const playerSide = new Map<string, 'HOME' | 'AWAY'>();
  for (const rosterEntry of summary?.roster ?? []) {
    const side = match?.participants.find(
      (participant) => participant.teamId === rosterEntry.teamId,
    )?.side;
    if (side) playerSide.set(rosterEntry.player.id, side);
  }
  const performance = new Map<
    string,
    {
      id: string;
      name: string;
      side: 'HOME' | 'AWAY';
      goals: number;
      assists: number;
      shootoutGoals: number;
      yellowCards: number;
      redCards: number;
      rating: number;
    }
  >();
  const performanceRow = (playerId: string) => {
    const existing = performance.get(playerId);
    if (existing) return existing;
    const row = {
      id: playerId,
      name: playerNames.get(playerId) ?? 'Unknown player',
      side: playerSide.get(playerId) ?? ('HOME' as const),
      goals: 0,
      assists: 0,
      shootoutGoals: 0,
      yellowCards: 0,
      redCards: 0,
      rating: 0,
    };
    performance.set(playerId, row);
    return row;
  };
  for (const goal of view?.goals ?? []) {
    if (goal.playerId && goal.type !== 'RECORD_OWN_GOAL') performanceRow(goal.playerId).goals += 1;
    if (goal.relatedPlayerId) performanceRow(goal.relatedPlayerId).assists += 1;
  }
  for (const card of view?.cards ?? []) {
    if (!card.playerId) continue;
    if (card.payload.color === 'YELLOW') performanceRow(card.playerId).yellowCards += 1;
    else performanceRow(card.playerId).redCards += 1;
  }
  for (const entry of view?.timeline ?? []) {
    if (entry.type === 'RECORD_SHOOTOUT_ATTEMPT' && entry.playerId && entry.payload.scored === true)
      performanceRow(entry.playerId).shootoutGoals += 1;
  }
  const topPerformers = [...performance.values()]
    .map((row) => ({
      ...row,
      rating:
        row.goals * 5 +
        row.assists * 3 +
        row.shootoutGoals * 2 -
        row.yellowCards -
        row.redCards * 3,
    }))
    .filter((row) => row.goals + row.assists + row.shootoutGoals > 0)
    .sort(
      (left, right) =>
        right.rating - left.rating ||
        right.goals - left.goals ||
        right.assists - left.assists ||
        left.name.localeCompare(right.name),
    );
  const bestPerformer = topPerformers[0];
  const winnerName = view?.result?.winner
    ? view.result.winner === 'HOME'
      ? homeTeam?.name
      : awayTeam?.name
    : view?.result?.draw
      ? 'Draw'
      : undefined;

  async function command(
    type: FootballEventType,
    payload: Record<string, unknown> = {},
    occurredAt?: string,
  ) {
    if (actionBlocked) {
      setStatus(
        offline.hasConflict
          ? 'Discard or resolve the rejected command before continuing.'
          : 'Wait for the writable scorer session to become ready.',
      );
      return;
    }
    await offline.queue({ eventType: type, payload, ...(occurredAt ? { occurredAt } : {}) });
  }

  async function confirmLineup(side: 'HOME' | 'AWAY') {
    const teamId = match?.participants.find((entry) => entry.side === side)?.teamId;
    const teamPlayers = summary?.roster.filter((entry) => entry.teamId === teamId) ?? [];
    if (teamPlayers.length < 11) {
      setStatus(`${side} needs at least 11 active roster players.`);
      return;
    }
    await command('CONFIRM_LINEUP', {
      side,
      starters: teamPlayers.slice(0, 11).map((entry) => entry.player.id),
      substitutes: teamPlayers.slice(11).map((entry) => entry.player.id),
    });
  }

  async function startKickoff() {
    await command('START_MATCH');
    await command('START_FIRST_HALF');
  }

  const setupSteps = [
    {
      label: 'Home lineup',
      title: `Confirm ${homeTeam?.name ?? 'home team'} lineup`,
      description: 'Review the starting eleven and substitutes before the match begins.',
      actionLabel: 'Confirm home lineup',
      complete: homeLineupConfirmed,
      disabled: actionBlocked || !summary || view?.status !== 'CREATED',
      action: () => void confirmLineup('HOME'),
    },
    {
      label: 'Away lineup',
      title: `Confirm ${awayTeam?.name ?? 'away team'} lineup`,
      description: 'Confirm the away starting eleven and substitutes.',
      actionLabel: 'Confirm away lineup',
      complete: awayLineupConfirmed,
      disabled: actionBlocked || !summary || view?.status !== 'CREATED',
      action: () => void confirmLineup('AWAY'),
    },
    {
      label: 'Match ready',
      title: 'Start the match and clock',
      description: 'Both lineups are locked. Kick off and start the first-half clock.',
      actionLabel: 'Start match & clock',
      complete: hasEvent('START_MATCH'),
      disabled: actionBlocked || !homeLineupConfirmed || !awayLineupConfirmed,
      action: () => void startKickoff(),
    },
    {
      label: 'First half',
      title: 'Start the first half',
      description: 'The match clock starts immediately after confirmation.',
      actionLabel: 'Start first half',
      complete: hasEvent('START_FIRST_HALF'),
      disabled: actionBlocked || view?.status !== 'LIVE' || view?.phase !== 'PRE_MATCH',
      action: () => void command('START_FIRST_HALF'),
    },
    {
      label: 'Half-time',
      title: 'End the first half',
      description: 'Stop first-half scoring and move the match into half-time.',
      actionLabel: 'End first half',
      complete: hasEvent('END_FIRST_HALF'),
      disabled: actionBlocked || view?.phase !== 'FIRST_HALF',
      action: () => void command('END_FIRST_HALF'),
    },
    {
      label: 'Second half',
      title: 'Start the second half',
      description: 'Resume live scoring for the second half.',
      actionLabel: 'Start second half',
      complete: hasEvent('START_SECOND_HALF'),
      disabled: actionBlocked || view?.phase !== 'HALF_TIME',
      action: () => void command('START_SECOND_HALF'),
    },
    {
      label: 'Full-time',
      title: 'End the second half',
      description: 'Finish regulation time and move to the configured result flow.',
      actionLabel: 'End second half',
      complete: hasEvent('END_SECOND_HALF'),
      disabled: actionBlocked || view?.phase !== 'SECOND_HALF',
      action: () => void command('END_SECOND_HALF'),
    },
  ];
  const currentStepIndex = setupSteps.findIndex((step) => !step.complete);
  const currentStep = currentStepIndex === -1 ? null : setupSteps[currentStepIndex];

  const playerPayload = { side: selectedSide, playerId: selectedPlayer };
  const pendingActionLabel = pendingAction
    ? pendingAction.type === 'RECORD_SHOOTOUT_ATTEMPT'
      ? pendingAction.extra?.scored
        ? 'Record scored shootout attempt'
        : 'Record missed shootout attempt'
      : (footballActionLabels[pendingAction.type] ?? pendingAction.type.replaceAll('_', ' '))
    : 'Record match event';
  const selectedTeam = match?.participants.find((entry) => entry.side === selectedSide)?.team;
  const selectedLineup = view?.lineups[selectedSide];
  const sentOffPlayers = new Set(
    (view?.cards ?? [])
      .filter((entry) => entry.type === 'GIVE_RED_CARD' || entry.type === 'GIVE_SECOND_YELLOW')
      .map((entry) => entry.playerId),
  );
  const yellowCardPlayers = new Set(
    (view?.cards ?? [])
      .filter((entry) => entry.type === 'GIVE_YELLOW_CARD')
      .map((entry) => entry.playerId),
  );
  const eligiblePlayers =
    pendingAction?.type === 'SUBSTITUTE_PLAYER'
      ? players.filter((player) => selectedLineup?.starters.includes(player.id))
      : players.filter(
          (player) =>
            (!selectedLineup || selectedLineup.starters.includes(player.id)) &&
            !sentOffPlayers.has(player.id) &&
            (pendingAction?.type !== 'GIVE_SECOND_YELLOW' || yellowCardPlayers.has(player.id)),
        );
  const substitutePlayers = players.filter((player) =>
    selectedLineup?.substitutes.includes(player.id),
  );

  function openPlayerAction(type: PendingFootballAction['type'], extra?: Record<string, unknown>) {
    const latestGoalSide = view?.goals.at(-1)?.side;
    setSelectedSide(type === 'RECORD_ASSIST' && latestGoalSide ? latestGoalSide : selectedSide);
    setSelectedPlayer('');
    setRelatedPlayer('');
    setPendingAction({
      type,
      ...(extra ? { extra } : {}),
      occurredAt: new Date().toISOString(),
      clock: view?.clock ?? '0:00',
    });
  }

  async function confirmPlayerAction() {
    if (!pendingAction || !selectedPlayer) return;
    if (pendingAction.type === 'CORRECT_LAST_GOAL') {
      await command(
        'CORRECT_EVENT',
        {
          targetSequence: events.at(-1)?.sequence,
          replacementType: 'RECORD_GOAL',
          replacementPayload: playerPayload,
        },
        pendingAction.occurredAt,
      );
    } else if (pendingAction.type === 'SUBSTITUTE_PLAYER') {
      if (!relatedPlayer) return;
      await command(
        'SUBSTITUTE_PLAYER',
        {
          side: selectedSide,
          playerOutId: selectedPlayer,
          playerInId: relatedPlayer,
        },
        pendingAction.occurredAt,
      );
    } else if (pendingAction.type === 'RECORD_ASSIST') {
      await command(
        'RECORD_ASSIST',
        { goalSequence: view?.goals.at(-1)?.sequence, playerId: selectedPlayer },
        pendingAction.occurredAt,
      );
    } else {
      await command(
        pendingAction.type,
        { ...playerPayload, ...pendingAction.extra },
        pendingAction.occurredAt,
      );
    }
    setPendingAction(null);
  }
  return (
    <ScorerShell matchLabel={selection?.label || matchId || 'Football scorer'}>
      <section id="match" className="scorer-section football-match-dashboard">
        {match && view ? (
          <>
            <Card
              className="football-match-result-card"
              title="Match overview"
              description="Live status, final result, and team comparison."
            >
              <div className="football-result-hero">
                <span>
                  <Badge
                    tone={
                      view.status === 'COMPLETED'
                        ? 'success'
                        : view.status === 'LIVE'
                          ? 'live'
                          : 'neutral'
                    }
                  >
                    {view.status}
                  </Badge>
                  <small>{view.phase.replaceAll('_', ' ')}</small>
                </span>
                <strong>
                  {view.score.HOME}–{view.score.AWAY}
                </strong>
                <span>
                  <small>{view.result ? 'Result' : 'Match state'}</small>
                  <b>
                    {winnerName ?? (view.status === 'LIVE' ? 'In progress' : 'Awaiting result')}
                  </b>
                </span>
              </div>

              <div className="football-team-comparison">
                {(['HOME', 'AWAY'] as const).map((side) => {
                  const team = side === 'HOME' ? homeTeam : awayTeam;
                  return (
                    <div key={side}>
                      <span className="football-team-badge">
                        {teamInitials(team?.name ?? side)}
                      </span>
                      <span>
                        <small>{side}</small>
                        <strong>{team?.name ?? `${side} team`}</strong>
                      </span>
                      <span className="football-team-comparison__numbers">
                        <b>{view.score[side]}</b>
                        <small>
                          {view.cards.filter((entry) => entry.side === side).length} cards ·{' '}
                          {view.substitutions.filter((entry) => entry.side === side).length} subs
                        </small>
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="football-result-meta">
                <span>
                  <small>Decision</small>
                  <strong>{view.result?.decidedBy?.replaceAll('_', ' ') ?? 'Pending'}</strong>
                </span>
                <span>
                  <small>Match clock</small>
                  <strong>{view.clock}</strong>
                </span>
                <span>
                  <small>Shootout</small>
                  <strong>
                    {view.shootout.HOME.attempts || view.shootout.AWAY.attempts
                      ? `${view.shootout.HOME.scored}–${view.shootout.AWAY.scored}`
                      : 'Not required'}
                  </strong>
                </span>
              </div>

              <Button variant="outline" disabled={busy} onClick={() => void load()}>
                Reload authoritative match
              </Button>
            </Card>

            <Card
              className="football-match-report-card"
              title="Performance report"
              description="Calculated from authoritative goals, assists, cards, penalties, and shootout events."
            >
              <div className="football-report-stats">
                <div>
                  <small>Goals</small>
                  <strong>{view.goals.length}</strong>
                </div>
                <div>
                  <small>Cards</small>
                  <strong>{totalCards}</strong>
                </div>
                <div>
                  <small>Subs</small>
                  <strong>{totalSubstitutions}</strong>
                </div>
                <div>
                  <small>Penalties</small>
                  <strong>{totalPenalties}</strong>
                </div>
                <div>
                  <small>Timeline events</small>
                  <strong>{view.timeline.length}</strong>
                </div>
              </div>

              <div className="football-player-of-match">
                <span className="football-player-of-match__mark" aria-hidden="true">
                  ★
                </span>
                <span>
                  <small>
                    {view.status === 'COMPLETED' ? 'Man of the match' : 'Current best performer'}
                  </small>
                  <strong>{bestPerformer?.name ?? 'Awaiting player contributions'}</strong>
                  <span>
                    {bestPerformer
                      ? `${bestPerformer.side === 'HOME' ? homeTeam?.name : awayTeam?.name} · ${bestPerformer.goals} goals · ${bestPerformer.assists} assists`
                      : 'Goals and assists will determine the performance ranking.'}
                  </span>
                </span>
                {bestPerformer ? <b>{bestPerformer.rating} pts</b> : null}
              </div>

              <div className="football-performer-list">
                <div className="football-performer-list__heading">
                  <span>
                    <small>Leaderboard</small>
                    <strong>Top performers</strong>
                  </span>
                  <small>Goals 5 pts · Assists 3 pts · Shootout 2 pts</small>
                </div>
                {topPerformers.length ? (
                  topPerformers.slice(0, 5).map((player, index) => (
                    <div className="football-performer-row" key={player.id}>
                      <span>{index + 1}</span>
                      <span>
                        <strong>{player.name}</strong>
                        <small>{player.side === 'HOME' ? homeTeam?.name : awayTeam?.name}</small>
                      </span>
                      <span className="football-performer-row__contributions">
                        {player.goals ? <small>{player.goals} G</small> : null}
                        {player.assists ? <small>{player.assists} A</small> : null}
                        {player.shootoutGoals ? <small>{player.shootoutGoals} SO</small> : null}
                        <b>{player.rating}</b>
                      </span>
                    </div>
                  ))
                ) : (
                  <p>No ranked player contributions yet.</p>
                )}
              </div>
            </Card>
          </>
        ) : (
          <Card
            title={selection ? 'Selected football match' : 'Football match'}
            description={
              selection
                ? 'Opened from the organizer dashboard. Reload the authoritative match state.'
                : 'Load a real organizer fixture and its active rosters.'
            }
          >
            {selection ? (
              <div className="scorer-selected-match">
                <strong>{selection.label || selection.matchId}</strong>
                <Button variant="outline" disabled={busy} onClick={() => void load()}>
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
                <Button disabled={busy} onClick={() => void load()}>
                  Load football match
                </Button>
              </div>
            )}
          </Card>
        )}
      </section>

      <section id="score" className="scorer-section scorer-score-section football-score-workspace">
        <section
          className="scorer-score-card scorer-score-card--football"
          aria-label="Football score"
        >
          <div className="football-team-score football-team-score--home">
            <span className="football-team-badge" aria-hidden="true">
              {teamInitials(homeTeam?.name ?? 'Home')}
            </span>
            <span className="football-team-copy">
              <small>Home</small>
              <span>{homeTeam?.name ?? 'Home team'}</span>
            </span>
            <strong>{view?.score.HOME ?? 0}</strong>
          </div>
          <div className="football-clock-module">
            <span className="football-period-tag">
              {view?.phase.replaceAll('_', ' ') ?? 'PRE MATCH'}
            </span>
            <strong>{view?.clock ?? '0:00'}</strong>
            <small>{view?.clockRunning ? 'Clock running' : 'Clock stopped'}</small>
          </div>
          <div className="football-team-score football-team-score--away">
            <strong>{view?.score.AWAY ?? 0}</strong>
            <span className="football-team-copy">
              <small>Away</small>
              <span>{awayTeam?.name ?? 'Away team'}</span>
            </span>
            <span className="football-team-badge" aria-hidden="true">
              {teamInitials(awayTeam?.name ?? 'Away')}
            </span>
          </div>
        </section>

        <Card
          className="football-control-panel football-setup-panel"
          title="Lineups and periods"
          description="Complete each match step in order. The server validates every transition."
        >
          <div className="football-progress" aria-label="Match setup progress">
            {setupSteps.map((step, index) => (
              <div className="football-progress__part" key={step.label}>
                <span
                  className={`football-progress__node${step.complete ? ' is-done' : ''}${index === currentStepIndex ? ' is-current' : ''}`}
                  title={step.label}
                >
                  {step.complete ? '✓' : index + 1}
                </span>
                {index < setupSteps.length - 1 ? (
                  <span
                    className={`football-progress__line${step.complete ? ' is-done' : ''}`}
                    aria-hidden="true"
                  />
                ) : null}
              </div>
            ))}
          </div>

          <div className={`football-focus-card${currentStep ? '' : ' is-complete'}`} role="status">
            <span className="football-focus-card__icon" aria-hidden="true">
              {currentStep ? currentStepIndex + 1 : '✓'}
            </span>
            <span className="football-focus-card__copy">
              <small>
                {offline.hasConflict ? 'Action required' : currentStep ? 'Next up' : 'Ready'}
              </small>
              <strong>
                {offline.hasConflict
                  ? 'Resolve the rejected command'
                  : (currentStep?.title ?? 'Regulation setup complete')}
              </strong>
              <span>
                {offline.hasConflict
                  ? (offline.conflictError ??
                    'Discard the rejected command to continue from confirmed match state.')
                  : (currentStep?.description ??
                    'Continue with result or extra-time controls when required.')}
              </span>
            </span>
            {offline.hasConflict ? (
              <Button onClick={() => void offline.discardConflicts()}>Discard command</Button>
            ) : currentStep ? (
              <Button disabled={currentStep.disabled} onClick={currentStep.action}>
                {currentStep.actionLabel}
              </Button>
            ) : null}
          </div>

          <div className="football-step-chips" aria-label="All match steps">
            {setupSteps.map((step, index) => (
              <span
                className={`football-step-chip${step.complete ? ' is-done' : ''}${index === currentStepIndex ? ' is-current' : ''}`}
                key={step.label}
              >
                <span>{step.complete ? '✓' : index + 1}</span>
                {step.label}
              </span>
            ))}
          </div>

          <div className="football-finish-controls">
            <div className="football-finish-controls__heading">
              <span>
                <small>Match finish</small>
                <strong>Extra time, shootout & result</strong>
              </span>
              <Badge tone={view?.phase === 'FULL_TIME' ? 'warning' : 'neutral'}>
                {view?.phase.replaceAll('_', ' ') ?? 'Not ready'}
              </Badge>
            </div>
            <div className="football-finish-grid">
              <Button
                variant="outline"
                disabled={actionBlocked || view?.phase !== 'FULL_TIME'}
                onClick={() => void command('START_EXTRA_TIME')}
              >
                Start extra time
              </Button>
              <Button
                variant="outline"
                disabled={actionBlocked || view?.phase !== 'EXTRA_TIME_FIRST'}
                onClick={() => void command('END_EXTRA_TIME_FIRST')}
              >
                End ET first
              </Button>
              <Button
                variant="outline"
                disabled={actionBlocked || view?.phase !== 'EXTRA_TIME_BREAK'}
                onClick={() => void command('START_EXTRA_TIME_SECOND')}
              >
                Start ET second
              </Button>
              <Button
                variant="outline"
                disabled={actionBlocked || view?.phase !== 'EXTRA_TIME_SECOND'}
                onClick={() => void command('END_EXTRA_TIME')}
              >
                End extra time
              </Button>
              <Button
                variant="outline"
                disabled={actionBlocked || view?.phase !== 'FULL_TIME'}
                onClick={() => void command('START_PENALTY_SHOOTOUT')}
              >
                Start shootout
              </Button>
              <Button
                variant="outline"
                disabled={actionBlocked || view?.phase !== 'SHOOTOUT'}
                onClick={() => openPlayerAction('RECORD_SHOOTOUT_ATTEMPT', { scored: true })}
              >
                Shootout scored
              </Button>
              <Button
                variant="outline"
                disabled={actionBlocked || view?.phase !== 'SHOOTOUT'}
                onClick={() => openPlayerAction('RECORD_SHOOTOUT_ATTEMPT', { scored: false })}
              >
                Shootout missed
              </Button>
              <Button
                disabled={actionBlocked || !view || !['FULL_TIME', 'SHOOTOUT'].includes(view.phase)}
                onClick={() => void command('COMPLETE_MATCH')}
              >
                Complete match
              </Button>
              <Button
                className="football-abandon-button"
                variant="outline"
                disabled={actionBlocked || !view || ['COMPLETED', 'ABANDONED'].includes(view.phase)}
                onClick={() => void command('ABANDON_MATCH')}
              >
                Abandon match
              </Button>
            </div>
          </div>

          <div className="football-sub-controls">
            <Button
              className="football-clock-button"
              variant="outline"
              disabled={
                actionBlocked ||
                (!view?.clockRunning && !(view?.status === 'PAUSED' && activePeriod))
              }
              onClick={() => void command(view?.clockRunning ? 'PAUSE_CLOCK' : 'RESUME_CLOCK')}
            >
              <span className="football-clock-button__icon" aria-hidden="true">
                {view?.clockRunning ? 'Ⅱ' : '▶'}
              </span>
              <span className="football-clock-button__label">
                {view?.clockRunning ? 'Pause clock' : 'Resume clock'}
              </span>
            </Button>
            <label className="football-added-time">
              <span className="football-added-time__label">
                <small>Period adjustment</small>
                <strong>Added time</strong>
              </span>
              <span className="football-added-time__field">
                <input
                  aria-label="Added minutes"
                  type="number"
                  min="0"
                  value={addedTime}
                  onChange={(event) => setAddedTime(event.target.value)}
                />
                <span>min</span>
              </span>
              <Button
                className="football-added-time__apply"
                disabled={actionBlocked || !activePeriod}
                onClick={() => void command('SET_ADDED_TIME', { minutes: Number(addedTime) })}
              >
                Apply
              </Button>
            </label>
          </div>
          <p
            className={`football-operation-status${offline.hasConflict ? ' is-error' : ''}`}
            aria-live="polite"
          >
            {offline.conflictError ?? status}
          </p>
        </Card>

        <Card
          className="football-control-panel football-events-panel"
          title="Match events"
          description="Tap an event. Its time is captured immediately, then choose the team and player."
        >
          <div className="scorer-action-grid">
            <button
              className="scorer-action"
              disabled={actionBlocked || !activePeriod}
              onClick={() => openPlayerAction('RECORD_GOAL')}
            >
              <span className="football-event-icon" aria-hidden="true">
                G
              </span>
              GOAL
            </button>
            <button
              className="scorer-action"
              disabled={actionBlocked || !activePeriod}
              onClick={() => openPlayerAction('RECORD_OWN_GOAL')}
            >
              <span className="football-event-icon" aria-hidden="true">
                OG
              </span>
              OWN GOAL
            </button>
            <button
              className="scorer-action"
              disabled={actionBlocked || !activePeriod}
              onClick={() => openPlayerAction('RECORD_PENALTY_GOAL')}
            >
              <span className="football-event-icon" aria-hidden="true">
                P
              </span>
              PENALTY GOAL
            </button>
            <button
              className="scorer-action"
              disabled={actionBlocked || !activePeriod}
              onClick={() => openPlayerAction('RECORD_MISSED_PENALTY')}
            >
              <span className="football-event-icon" aria-hidden="true">
                ×
              </span>
              MISSED PEN
            </button>
            <button
              className="scorer-action scorer-action--extra"
              disabled={actionBlocked || !activePeriod}
              onClick={() => openPlayerAction('GIVE_YELLOW_CARD')}
            >
              <span
                className="football-event-icon football-event-icon--yellow"
                aria-hidden="true"
              />
              YELLOW
            </button>
            <button
              className="scorer-action scorer-action--wicket"
              disabled={actionBlocked || !activePeriod}
              onClick={() => openPlayerAction('GIVE_SECOND_YELLOW')}
            >
              <span className="football-event-icon football-event-icon--cards" aria-hidden="true" />
              2ND YELLOW
            </button>
            <button
              className="scorer-action scorer-action--wicket"
              disabled={actionBlocked || !activePeriod}
              onClick={() => openPlayerAction('GIVE_RED_CARD')}
            >
              <span className="football-event-icon football-event-icon--red" aria-hidden="true" />
              RED
            </button>
            <button
              className="scorer-action"
              disabled={actionBlocked || !activePeriod}
              onClick={() => openPlayerAction('SUBSTITUTE_PLAYER')}
            >
              <span className="football-event-icon" aria-hidden="true">
                ↔
              </span>
              SUBSTITUTE
            </button>
            <button
              className="scorer-action"
              disabled={actionBlocked || !activePeriod || !view?.goals.at(-1)}
              onClick={() => openPlayerAction('RECORD_ASSIST')}
            >
              <span className="football-event-icon" aria-hidden="true">
                A
              </span>
              ASSIST LAST GOAL
            </button>
          </div>
          <div className="football-activity-log">
            <h3>Recent activity</h3>
            <div className="football-activity-list">
              {view?.timeline.length ? (
                [...view.timeline]
                  .reverse()
                  .slice(0, 6)
                  .map((entry) => {
                    const playerName = entry.playerId
                      ? (playerNames.get(entry.playerId) ?? 'Unknown player')
                      : entry.side === 'HOME'
                        ? (homeTeam?.name ?? 'Home')
                        : entry.side === 'AWAY'
                          ? (awayTeam?.name ?? 'Away')
                          : 'Match';
                    const assistName = entry.relatedPlayerId
                      ? playerNames.get(entry.relatedPlayerId)
                      : undefined;
                    return (
                      <div className="football-activity-item" key={entry.sequence}>
                        <time>{entry.minute}&apos;</time>
                        <span>
                          {eventShortLabels[entry.type] ?? entry.type.replaceAll('_', ' ')}
                        </span>
                        <span className="football-activity-person">
                          <strong>
                            {playerName}
                            {assistName ? (
                              <>
                                {' '}
                                <small className="football-inline-assist">
                                  (Assist: {assistName})
                                </small>
                              </>
                            ) : null}
                          </strong>
                        </span>
                      </div>
                    );
                  })
              ) : (
                <p>No match events recorded yet.</p>
              )}
            </div>
          </div>
        </Card>
      </section>

      <section id="more" className="scorer-section">
        <Card
          title="Scorer session and offline safety"
          description="Review synchronization, recovery, and the writable scorer lease."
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
              <>
                <Button variant="outline" onClick={() => void offline.discardConflicts()}>
                  Discard rejected command
                </Button>
                <Button variant="outline" onClick={() => void offline.resolveConflict()}>
                  Reload and retry after review
                </Button>
              </>
            ) : null}
          </div>
          <div className="scorer-footer-actions">
            <p aria-live="polite">{status}</p>
            <Badge tone={busy || offline.syncing ? 'warning' : 'success'}>
              {busy || offline.syncing
                ? 'Synchronizing…'
                : `${events.length} synchronized · ${offline.pending.length} pending`}
            </Badge>
          </div>
        </Card>
      </section>

      <section id="timeline" className="scorer-section">
        <Card
          className="football-timeline-panel"
          title="Match timeline"
          description="A chronological match log with player names, teams, assists, and score progression."
        >
          <div className="football-timeline-summary" aria-label="Match event summary">
            <div>
              <small>Score</small>
              <strong>
                {view?.score.HOME ?? 0}–{view?.score.AWAY ?? 0}
              </strong>
            </div>
            <div>
              <small>Goals</small>
              <strong>{view?.goals.length ?? 0}</strong>
            </div>
            <div>
              <small>Cards</small>
              <strong>{totalCards}</strong>
            </div>
            <div>
              <small>Substitutions</small>
              <strong>{totalSubstitutions}</strong>
            </div>
            <div>
              <small>Penalties</small>
              <strong>{totalPenalties}</strong>
            </div>
            <div>
              <small>Clock</small>
              <strong>{view?.clock ?? '0:00'}</strong>
            </div>
          </div>

          <div className="football-correction-bar">
            <span>
              <small>Audit-safe corrections</small>
              <strong>
                {events.length
                  ? `Last source event #${events.at(-1)?.sequence}: ${events.at(-1)?.eventType.replaceAll('_', ' ')}`
                  : 'No source event available'}
              </strong>
            </span>
            <div>
              <Button
                variant="outline"
                disabled={actionBlocked || !events.length}
                onClick={() =>
                  void command('CANCEL_EVENT', { targetSequence: events.at(-1)?.sequence })
                }
              >
                Cancel last event
              </Button>
              <Button
                variant="outline"
                disabled={actionBlocked || !events.length}
                onClick={() => openPlayerAction('CORRECT_LAST_GOAL')}
              >
                Correct last as goal
              </Button>
            </div>
          </div>

          <div className="football-timeline-list" aria-label="Match events">
            {timelineEntries.length ? (
              timelineEntries.map((entry) => {
                const visual = eventVisual(entry.type);
                const playerName = entry.playerId
                  ? (playerNames.get(entry.playerId) ?? 'Unknown player')
                  : 'Match event';
                const relatedName = entry.relatedPlayerId
                  ? (playerNames.get(entry.relatedPlayerId) ?? 'Unknown player')
                  : undefined;
                const teamName =
                  entry.side === 'HOME'
                    ? (homeTeam?.name ?? 'Home')
                    : entry.side === 'AWAY'
                      ? (awayTeam?.name ?? 'Away')
                      : 'Match';
                return (
                  <article
                    className={`football-timeline-row football-timeline-row--${visual.tone}`}
                    key={entry.sequence}
                  >
                    <time>{entry.minute}&apos;</time>
                    <span className="football-timeline-row__icon" aria-hidden="true">
                      {visual.icon}
                    </span>
                    <span className="football-timeline-row__copy">
                      <small>
                        {eventShortLabels[entry.type] ?? entry.type.replaceAll('_', ' ')}
                      </small>
                      <strong>
                        {entry.type === 'SUBSTITUTE_PLAYER' && relatedName
                          ? `${relatedName} on · ${playerName} off`
                          : playerName}
                        {entry.type !== 'SUBSTITUTE_PLAYER' && relatedName ? (
                          <>
                            {' '}
                            <small className="football-inline-assist">
                              (Assist: {relatedName})
                            </small>
                          </>
                        ) : null}
                      </strong>
                      <span>{teamName}</span>
                    </span>
                    <span className="football-timeline-row__score">
                      {scoreBySequence.get(entry.sequence)}
                    </span>
                  </article>
                );
              })
            ) : (
              <div className="football-timeline-empty">
                <strong>No match activity yet</strong>
                <span>Goals, cards, penalties and substitutions will appear here.</span>
              </div>
            )}
          </div>
        </Card>
      </section>

      <AlertDialog
        open={Boolean(pendingAction)}
        onOpenChange={(open) => {
          if (!open) setPendingAction(null);
        }}
        title={pendingActionLabel}
        description={`Event time captured at ${pendingAction?.clock ?? view?.clock ?? '0:00'}. Select the team and player to confirm.`}
      >
        <div className="football-event-picker">
          <div className="football-team-tabs" role="tablist" aria-label="Select team">
            {match?.participants.map((participant) => {
              const assistSide = view?.goals.at(-1)?.side;
              const disabled =
                pendingAction?.type === 'RECORD_ASSIST' && participant.side !== assistSide;
              return (
                <button
                  type="button"
                  role="tab"
                  key={participant.side}
                  disabled={disabled}
                  aria-selected={selectedSide === participant.side}
                  onClick={() => {
                    setSelectedSide(participant.side);
                    setSelectedPlayer('');
                    setRelatedPlayer('');
                  }}
                >
                  <small>{participant.side === 'HOME' ? 'Home' : 'Away'}</small>
                  <strong>{participant.team.name}</strong>
                </button>
              );
            })}
          </div>

          <div className="football-event-picker__heading">
            <span>
              {pendingAction?.type === 'SUBSTITUTE_PLAYER' ? 'Player going off' : 'Player'}
            </span>
            <strong>{selectedTeam?.name ?? selectedSide}</strong>
          </div>
          <div className="football-player-list" role="listbox" aria-label="Select player">
            {eligiblePlayers.length ? (
              eligiblePlayers.map((player) => (
                <button
                  type="button"
                  role="option"
                  key={player.id}
                  aria-selected={selectedPlayer === player.id}
                  onClick={() => setSelectedPlayer(player.id)}
                >
                  <span>{player.displayName.slice(0, 1).toUpperCase()}</span>
                  <strong>{player.displayName}</strong>
                </button>
              ))
            ) : (
              <p className="football-player-list__empty">No eligible players for this event.</p>
            )}
          </div>

          {pendingAction?.type === 'SUBSTITUTE_PLAYER' ? (
            <>
              <div className="football-event-picker__heading">
                <span>Player coming on</span>
                <strong>{selectedTeam?.name ?? selectedSide}</strong>
              </div>
              <div className="football-player-list" role="listbox" aria-label="Select substitute">
                {substitutePlayers.length ? (
                  substitutePlayers.map((player) => (
                    <button
                      type="button"
                      role="option"
                      key={player.id}
                      aria-selected={relatedPlayer === player.id}
                      onClick={() => setRelatedPlayer(player.id)}
                    >
                      <span>{player.displayName.slice(0, 1).toUpperCase()}</span>
                      <strong>{player.displayName}</strong>
                    </button>
                  ))
                ) : (
                  <p className="football-player-list__empty">No substitutes are available.</p>
                )}
              </div>
            </>
          ) : null}

          <div className="football-event-picker__actions">
            <Button variant="outline" onClick={() => setPendingAction(null)}>
              Cancel
            </Button>
            <Button
              disabled={
                !selectedPlayer ||
                (pendingAction?.type === 'SUBSTITUTE_PLAYER' && !relatedPlayer) ||
                actionBlocked
              }
              onClick={() => void confirmPlayerAction()}
            >
              {pendingActionLabel} at {pendingAction?.clock ?? view?.clock ?? '0:00'}
            </Button>
          </div>
        </div>
      </AlertDialog>
    </ScorerShell>
  );
}
