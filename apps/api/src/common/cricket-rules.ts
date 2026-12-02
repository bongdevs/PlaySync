import type { CricketEvent, MatchSettings } from '@playsync/cricket-engine';

export type StoredMatchEvent = {
  sequence: number;
  id: string;
  commandId: string;
  eventType: string;
  eventVersion: number;
  payload: unknown;
  occurredAt: Date;
};

/** Reads limited-overs settings from free-form tournament rules, falling back to T20 defaults. */
export function cricketSettingsFromRules(rules: unknown): MatchSettings {
  const source = rules && typeof rules === 'object' ? (rules as Record<string, unknown>) : {};
  const overs = Number(source.overs ?? 20);
  const ballsPerOver = Number(source.ballsPerOver ?? 6);
  return {
    overs: Number.isInteger(overs) && overs > 0 ? overs : 20,
    ballsPerOver: Number.isInteger(ballsPerOver) && ballsPerOver > 0 ? ballsPerOver : 6,
  };
}

/** Maps persisted MatchEvent rows to the cricket engine's event shape. */
export function toCricketEvents(events: readonly StoredMatchEvent[]): CricketEvent[] {
  return events.map((event) => ({
    sequence: event.sequence,
    id: event.id,
    commandId: event.commandId,
    type: event.eventType as CricketEvent['type'],
    version: event.eventVersion,
    payload: event.payload as Record<string, unknown>,
    occurredAt: event.occurredAt.toISOString(),
  }));
}
