'use client';

import { AlertDialog, Badge, Button, Card, ScorerShell } from '@playsync/ui';
import { useEffect, useMemo, useState } from 'react';
import { rebuild, project } from '@playsync/cricket-engine';
import { apiRequest } from './api-client';

type Event = { sequence: number; eventType: string; payload: Record<string, unknown> };
type View = {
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

export function ScorerClient({ apiUrl }: { apiUrl: string }) {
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
  const [dialog, setDialog] = useState<'wicket' | 'extra' | null>(null);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || '{}') as Record<string, string>;
      setMatchId(saved.matchId || '');
      setOrganizationId(saved.organizationId || '');
      setTournamentId(saved.tournamentId || '');
    } catch {
      /* ignore corrupt refresh state */
    }
  }, []);
  useEffect(() => {
    if (matchId && organizationId && tournamentId) void loadEvents();
  }, [matchId, organizationId, tournamentId]);
  useEffect(() => {
    try {
      const state = rebuild(
        events.map((event) => ({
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
  }, [events]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (busy) return;
      const key = event.key;
      if (/^[0-6]$/.test(key)) void submit({ runs: Number(key) });
      else if (key.toLowerCase() === 'w') setDialog('wicket');
      else if (key.toLowerCase() === 'u') void undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  const path = useMemo(
    () => `/organizations/${organizationId}/tournaments/${tournamentId}/matches/${matchId}/events`,
    [organizationId, tournamentId, matchId],
  );
  async function loadEvents() {
    try {
      const loaded = await apiRequest<Event[]>(apiUrl, path);
      setEvents(loaded);
      setStatus('Server-confirmed state loaded.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not load match events.');
    }
  }
  async function submit(payload: Record<string, unknown>, eventType = 'RECORD_DELIVERY') {
    if (busy || !matchId) return;
    setBusy(true);
    const commandId = crypto.randomUUID();
    try {
      const saved = await apiRequest<Event>(apiUrl, path, {
        method: 'POST',
        body: JSON.stringify({ commandId, expectedVersion: events.length, eventType, payload }),
      });
      setEvents((current) => [...current, saved]);
      setStatus('Saved on server.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Save failed.');
    } finally {
      setBusy(false);
    }
  }
  function undo() {
    const previous = events.at(-1);
    if (!previous) return setStatus('Nothing to undo.');
    setStatus('Undo requires a correction command in the next step.');
  }
  function chooseMatch() {
    localStorage.setItem(KEY, JSON.stringify({ matchId, organizationId, tournamentId }));
    void loadEvents();
  }
  return (
    <ScorerShell matchLabel={matchId || 'Cricket scorer'}>
      <Card
        title="Match setup"
        description="Use IDs from the organizer match URL, then load the server event stream."
      >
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
      </Card>
      <Card title="Pre-match flow" description="Confirm the match state before scoring deliveries.">
        <div className="scorer-dialog-actions">
          <Button
            disabled={!matchId || busy || events.length > 0}
            onClick={() => void submit({}, 'START_MATCH')}
          >
            Start match
          </Button>
          <Button
            disabled={!matchId || busy || events.length < 1}
            onClick={() => void submit({ batting: 'A' }, 'START_INNINGS')}
          >
            Start innings
          </Button>
          <Button
            disabled={!matchId || busy || events.length < 2}
            onClick={() =>
              void submit(
                { striker: 'Striker', nonStriker: 'Non-striker' },
                'SELECT_OPENING_BATTERS',
              )
            }
          >
            Select batters
          </Button>
          <Button
            disabled={!matchId || busy || events.length < 3}
            onClick={() => void submit({ bowler: 'Bowler' }, 'SELECT_BOWLER')}
          >
            Select bowler
          </Button>
        </div>
      </Card>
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
            {view.striker || '—'} · {view.nonStriker || '—'}
          </strong>
        </div>
        <div>
          <span>Bowler</span>
          <strong>{view.currentBowler || '—'}</strong>
        </div>
      </section>
      <Card title="Record delivery" description="Keyboard: 0–6 runs, W wicket, U undo.">
        <div className="scorer-action-grid">
          {[0, 1, 2, 3, 4, 5, 6].map((runs) => (
            <button
              className={`scorer-action ${runs === 4 ? 'scorer-action--four' : runs === 6 ? 'scorer-action--six' : ''}`}
              key={runs}
              type="button"
              disabled={busy || !matchId}
              onClick={() => void submit({ runs })}
            >
              {runs}
            </button>
          ))}
          <button
            className="scorer-action scorer-action--extra"
            disabled={busy || !matchId}
            onClick={() => setDialog('extra')}
          >
            EXTRAS
          </button>
          <button
            className="scorer-action scorer-action--wicket"
            disabled={busy || !matchId}
            onClick={() => setDialog('wicket')}
          >
            WICKET
          </button>
        </div>
      </Card>
      <div className="scorer-footer-actions">
        <p aria-live="polite">{status}</p>
        <Badge tone={busy ? 'warning' : 'success'}>
          {busy ? 'Saving…' : `${events.length} synchronized events`}
        </Badge>
        <Button variant="outline" disabled={!events.length || busy} onClick={() => void undo()}>
          Undo
        </Button>
      </div>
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
          <Button variant="outline" onClick={() => setDialog(null)}>
            Cancel
          </Button>
        </div>
      </AlertDialog>
    </ScorerShell>
  );
}
