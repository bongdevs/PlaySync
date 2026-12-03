import { z } from 'zod';

export const overlaySdkVersion = 2;

export const overlayKinds = [
  'broadcast',
  'scorebar',
  'batters',
  'bowler',
  'last-over',
  'partnership',
  'chase',
  'equation',
  'full-scorecard',
  'playing-xi',
  'points-table',
  'match-intro',
  'toss',
  'player-card',
  'match-result',
  'lower-third',
  'sponsor',
  'event-animation',
] as const;

export type OverlayKind = (typeof overlayKinds)[number];

/** Graphics the operator can put on air inside the all-in-one broadcast source. */
export const onAirGraphics = [
  'batters',
  'bowler',
  'last-over',
  'partnership',
  'chase',
  'equation',
  'full-scorecard',
  'playing-xi',
  'points-table',
  'match-intro',
  'toss',
  'player-card',
  'match-result',
  'lower-third',
] as const satisfies readonly OverlayKind[];
export type OnAirGraphic = (typeof onAirGraphics)[number];

/** The size presets offered to organizers; `scale` can also hold any value in between. */
export const overlaySizes = [
  { value: 'small', label: 'Small', scale: 0.9 },
  { value: 'medium', label: 'Medium', scale: 1.15 },
  { value: 'large', label: 'Large', scale: 1.4 },
] as const;

export const overlayThemeSchema = z.enum([
  'international',
  'black',
  'light',
  'emerald',
  'midnight',
  'broadcast',
]);
export type OverlayTheme = z.infer<typeof overlayThemeSchema>;

const hexColor = z.string().regex(/^#[0-9a-f]{6}$/i);
export const overlayConfigSchema = z.object({
  theme: overlayThemeSchema.default('international'),
  position: z.enum(['top', 'bottom']).default('bottom'),
  horizontal: z.enum(['left', 'center', 'right']).default('center'),
  /** Graphic size: about 0.9 small, 1.15 medium, 1.4 large (see overlaySizes). */
  scale: z.number().min(0.5).max(2).default(1.15),
  fontScale: z.number().min(0.75).max(1.75).default(1),
  safeAreaX: z.number().min(0).max(20).default(4),
  safeAreaY: z.number().min(0).max(20).default(4),
  homeColor: hexColor.default('#13b8a6'),
  awayColor: hexColor.default('#f5b942'),
  accentColor: hexColor.default('#f5b942'),
  sponsorFileId: z.uuid().nullable().default(null),
  /** Use each team's own colour instead of homeColor/awayColor. */
  teamColors: z.boolean().default(true),
  /** Broadcast source: the graphic currently on air, or none. */
  activeGraphic: z.enum(onAirGraphics).nullable().default(null),
  showScorebar: z.boolean().default(true),
  /** In a chase, keep "need X runs from Y balls" above the scorebar. */
  autoEquation: z.boolean().default(true),
  autoEvents: z.boolean().default(true),
  sponsorOnScorebar: z.boolean().default(true),
  sponsors: z
    .array(z.object({ name: z.string().trim().max(60), fileId: z.uuid().nullable() }))
    .max(8)
    .default([]),
  tournamentLogoFileId: z.uuid().nullable().default(null),
  spotlightPlayerId: z.uuid().nullable().default(null),
  lowerThird: z
    .object({ title: z.string().trim().max(80), subtitle: z.string().trim().max(140) })
    .default({ title: '', subtitle: '' }),
});
export type OverlayConfig = z.infer<typeof overlayConfigSchema>;
export const defaultOverlayConfig: OverlayConfig = overlayConfigSchema.parse({});

export type OverlayPlayer = {
  id: string;
  name: string;
  photoUrl?: string | null;
  shirtNumber: string | null;
  role: string | null;
  captain: boolean;
  wicketkeeper: boolean;
};
export type OverlayTeam = {
  id: string | null;
  name: string;
  shortName: string;
  color: string;
  logoUrl: string | null;
  side: 'HOME' | 'AWAY';
  players: OverlayPlayer[];
};
export type OverlayScore = {
  sport?: 'cricket' | 'football';
  /** Cricket only: 'A' is the first (home) participant, 'B' the second. */
  battingSide?: 'A' | 'B' | undefined;
  status?: string | undefined;
  inningsNumber?: number | undefined;
  score: number;
  wickets: number;
  overs: string;
  striker?: string | undefined;
  nonStriker?: string | undefined;
  currentBowler?: string | undefined;
  batters: Record<string, { runs: number; balls: number; fours: number; sixes: number }>;
  bowlers: Record<
    string,
    { legalBalls: number; runs: number; wickets: number; wides: number; noBalls: number }
  >;
  extras?:
    | { wides: number; noBalls: number; byes: number; legByes: number; penalty: number }
    | undefined;
  lastOver: string[];
  legalBalls?: number | undefined;
  maxOvers?: number | undefined;
  ballsPerOver?: number | undefined;
  inningsEnded?: boolean | undefined;
  toss?: { winner: 'A' | 'B'; decision: 'BAT' | 'BOWL' } | undefined;
  partnership?: { runs: number; balls: number; batters: [string, string] } | undefined;
  fallOfWickets?: Array<{ wicket: number; score: number; batter: string; ball: number }>;
  innings?: Array<{
    batting: 'A' | 'B';
    score: number;
    wickets: number;
    overs: string;
    legalBalls: number;
    ended: boolean;
    batters: Record<
      string,
      { runs: number; balls: number; fours: number; sixes: number; out?: boolean }
    >;
    bowlers: Record<
      string,
      { legalBalls: number; runs: number; wickets: number; maidens?: number }
    >;
    extras?: { wides: number; noBalls: number; byes: number; legByes: number; penalty: number };
    fallOfWickets?: Array<{ wicket: number; score: number; batter: string; ball: number }>;
  }>;
  playerOfMatch?: string | undefined;
  target?: number | undefined;
  runRate: number;
  requiredRunRate?: number | undefined;
  result?:
    | {
        winner?: 'A' | 'B' | undefined;
        tie?: boolean | undefined;
        noResult?: boolean | undefined;
        margin?: string | undefined;
      }
    | undefined;
  football?:
    | {
        home: number;
        away: number;
        phase: string;
        clock: string;
        clockSeconds: number;
        clockRunning: boolean;
        /** Added minutes announced for the period being played (0 when none). */
        addedTime?: number;
        halfMinutes?: number;
        extraTimeMinutes?: number;
        playersPerSide?: number;
        stats?: Record<'HOME' | 'AWAY', FootballTeamStats>;
        lineups: Partial<
          Record<
            'HOME' | 'AWAY',
            {
              starters: string[];
              substitutes: string[];
              goalkeeperId?: string;
              captainId?: string;
            }
          >
        >;
        timeline: Array<{
          sequence: number;
          type: string;
          side?: 'HOME' | 'AWAY';
          playerId?: string;
          relatedPlayerId?: string;
          minute: number;
          phase?: string;
          payload?: Record<string, unknown>;
        }>;
        shootout: Record<'HOME' | 'AWAY', { scored: number; attempts: number }>;
        result?: {
          winner?: 'HOME' | 'AWAY';
          draw: boolean;
          decidedBy?: string;
        };
      }
    | undefined;
};
export type FootballTeamStats = {
  shots: number;
  shotsOnTarget: number;
  corners: number;
  fouls: number;
  offsides: number;
  saves: number;
  yellowCards: number;
  redCards: number;
};
export type OverlaySnapshot = {
  overlayId: string;
  sequence: number;
  enabled: boolean;
  expiresAt: string | null;
  configuration: OverlayConfig;
  match: {
    code: string;
    name: string | null;
    roundLabel: string | null;
    status: string;
    tournamentName: string;
    tournamentLogoUrl?: string | null;
    scheduledAt?: string | null;
    venue?: string | null;
  };
  teams: OverlayTeam[];
  standings: Array<{
    teamId: string;
    name: string;
    played: number;
    won: number;
    lost: number;
    tied: number;
    points: number;
    goalsFor?: number;
    goalsAgainst?: number;
    goalDifference?: number;
  }>;
  score: OverlayScore;
  sponsor: { name: string; logoUrl: string | null } | null;
  sponsors: Array<{ name: string; logoUrl: string | null }>;
  generatedAt: string;
};
export type OverlayRealtimeEvent = {
  eventId: string;
  sequence: number;
  eventType: string;
  payload: Record<string, unknown>;
};

type FootballOverlayProjection = {
  score: Record<'HOME' | 'AWAY', number>;
  phase: string;
  clock: string;
  clockSeconds: number;
  clockRunning: boolean;
  addedTime?: Partial<Record<string, number>>;
  halfMinutes?: number;
  extraTimeMinutes?: number;
  playersPerSide?: number;
  stats?: NonNullable<OverlayScore['football']>['stats'];
  lineups: NonNullable<OverlayScore['football']>['lineups'];
  timeline: NonNullable<OverlayScore['football']>['timeline'];
  shootout: NonNullable<OverlayScore['football']>['shootout'];
  result?: NonNullable<OverlayScore['football']>['result'] | undefined;
};

export function mapProjectionToOverlayScore(
  sport: 'cricket' | 'football',
  projection: OverlayScore | FootballOverlayProjection,
): OverlayScore {
  if (sport === 'cricket') {
    const cricket = projection as OverlayScore;
    return { ...cricket, sport: 'cricket' };
  }
  const football = projection as FootballOverlayProjection;
  return {
    sport: 'football',
    score: 0,
    wickets: 0,
    overs: '0.0',
    batters: {},
    bowlers: {},
    lastOver: [],
    runRate: 0,
    football: {
      home: football.score.HOME,
      away: football.score.AWAY,
      phase: football.phase,
      clock: football.clock,
      clockSeconds: football.clockSeconds,
      clockRunning: football.clockRunning,
      addedTime: football.addedTime?.[football.phase] ?? 0,
      ...(football.halfMinutes ? { halfMinutes: football.halfMinutes } : {}),
      ...(football.extraTimeMinutes ? { extraTimeMinutes: football.extraTimeMinutes } : {}),
      ...(football.playersPerSide ? { playersPerSide: football.playersPerSide } : {}),
      ...(football.stats ? { stats: football.stats } : {}),
      lineups: football.lineups,
      timeline: football.timeline,
      shootout: football.shootout,
      ...(football.result ? { result: football.result } : {}),
    },
  };
}

export class AnimationDeduplicator {
  private readonly seen = new Set<string>();
  private highestSequence = 0;

  accept(eventId: string, sequence: number): boolean {
    if (this.seen.has(eventId) || sequence <= this.highestSequence) return false;
    this.seen.add(eventId);
    this.highestSequence = sequence;
    if (this.seen.size > 250) {
      const oldest = this.seen.values().next().value;
      if (oldest) this.seen.delete(oldest);
    }
    return true;
  }

  recover(sequence: number): void {
    this.highestSequence = Math.max(this.highestSequence, sequence);
  }
}
