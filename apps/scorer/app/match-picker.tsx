'use client';

import { Badge, Button, Card, EmptyState, ErrorState } from '@playsync/ui';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest, ApiRequestError } from './api-client';

export type ScorableMatch = {
  id: string;
  code: string;
  name: string | null;
  roundLabel: string | null;
  status: 'SCHEDULED' | 'READY' | 'LIVE' | 'PAUSED';
  scheduledAt: string | null;
  sport: 'cricket' | 'football';
  organization: { id: string; name: string };
  tournament: { id: string; name: string };
  teams: string[];
};

type State =
  | { kind: 'loading' }
  | { kind: 'signed-out' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; items: ScorableMatch[] };

export function matchLabel(match: ScorableMatch) {
  const teams = match.teams.length >= 2 ? `${match.teams[0]} vs ${match.teams[1]}` : null;
  return match.name || teams || match.code;
}

/** Builds the scorer URL that ScorerClient already understands. */
export function scorerHref(match: ScorableMatch) {
  const params = new URLSearchParams({
    organizationId: match.organization.id,
    tournamentId: match.tournament.id,
    matchId: match.id,
    sport: match.sport,
    label: matchLabel(match),
  });
  return `/?${params.toString()}`;
}

function when(value: string | null) {
  if (!value) return 'Time not set';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(value),
  );
}

export function MatchPicker({ apiUrl, webUrl }: { apiUrl: string; webUrl: string }) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const load = useCallback(async () => {
    setState({ kind: 'loading' });
    try {
      const result = await apiRequest<{ items: ScorableMatch[] }>(apiUrl, '/scorer/matches');
      setState({ kind: 'ready', items: result.items });
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 401) {
        setState({ kind: 'signed-out' });
      } else {
        setState({
          kind: 'error',
          message: error instanceof Error ? error.message : 'Could not load your matches.',
        });
      }
    }
  }, [apiUrl]);
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Card
      className="match-picker"
      title="Your matches"
      description="Matches you can score right now. Live matches are listed first."
    >
      {state.kind === 'loading' ? <p aria-live="polite">Loading your matches…</p> : null}
      {state.kind === 'signed-out' ? (
        <EmptyState
          title="Sign in to score"
          description="Sign in with your PlaySync account, then come back to this page."
          action={
            <a className="ps-button ps-button--primary ps-button--md" href={`${webUrl}/auth/login`}>
              Sign in
            </a>
          }
        />
      ) : null}
      {state.kind === 'error' ? (
        <ErrorState description={state.message} onRetry={() => void load()} />
      ) : null}
      {state.kind === 'ready' && !state.items.length ? (
        <EmptyState
          title="No matches to score"
          description="Matches appear here once they are scheduled in a published tournament and you can score them: as an organizer, or as the scorer assigned to the match or tournament."
          action={
            <Button variant="outline" onClick={() => void load()}>
              Refresh
            </Button>
          }
        />
      ) : null}
      {state.kind === 'ready' && state.items.length ? (
        <ul className="match-picker__list">
          {state.items.map((match) => (
            <li key={match.id}>
              <a className="match-picker__item" href={scorerHref(match)}>
                <span className="match-picker__title">
                  <strong>{matchLabel(match)}</strong>
                  {match.status === 'LIVE' || match.status === 'PAUSED' ? (
                    <Badge tone="live">{match.status === 'LIVE' ? 'Live' : 'Paused'}</Badge>
                  ) : (
                    <Badge>{match.sport === 'football' ? 'Football' : 'Cricket'}</Badge>
                  )}
                </span>
                <span className="match-picker__meta">
                  {match.tournament.name}
                  {match.roundLabel ? ` · ${match.roundLabel}` : ''} · {when(match.scheduledAt)}
                </span>
                <span className="match-picker__meta">{match.organization.name}</span>
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}
