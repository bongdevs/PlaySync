import { z } from 'zod';

export const overlaySdkVersion = 2;

export const overlayKinds = [
  'scorebar',
  'batters',
  'bowler',
  'last-over',
  'full-scorecard',
  'playing-xi',
  'points-table',
  'match-result',
  'sponsor',
  'event-animation',
] as const;

export type OverlayKind = (typeof overlayKinds)[number];
export const overlayThemeSchema = z.enum(['midnight', 'light', 'broadcast']);
export type OverlayTheme = z.infer<typeof overlayThemeSchema>;

const hexColor = z.string().regex(/^#[0-9a-f]{6}$/i);
export const overlayConfigSchema = z.object({
  theme: overlayThemeSchema.default('midnight'),
  position: z.enum(['top', 'bottom']).default('bottom'),
  horizontal: z.enum(['left', 'center', 'right']).default('center'),
  scale: z.number().min(0.5).max(2).default(1),
  fontScale: z.number().min(0.75).max(1.75).default(1),
  safeAreaX: z.number().min(0).max(20).default(4),
  safeAreaY: z.number().min(0).max(20).default(4),
  homeColor: hexColor.default('#13b8a6'),
  awayColor: hexColor.default('#f5b942'),
  accentColor: hexColor.default('#f5b942'),
  sponsorFileId: z.uuid().nullable().default(null),
});
export type OverlayConfig = z.infer<typeof overlayConfigSchema>;
export const defaultOverlayConfig: OverlayConfig = overlayConfigSchema.parse({});

export type OverlayPlayer = {
  id: string;
  name: string;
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
  }>;
  score: OverlayScore;
  sponsor: { name: string; logoUrl: string | null } | null;
  generatedAt: string;
};
export type OverlayRealtimeEvent = {
  eventId: string;
  sequence: number;
  eventType: string;
  payload: Record<string, unknown>;
};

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
