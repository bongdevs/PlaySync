import {
  defaultStandingsConfig,
  rankingKeys,
  type StandingsConfig,
} from '@playsync/cricket-engine';
import { z } from 'zod';

export const standingsConfigSchema = z
  .object({
    pointsForWin: z.number().int().min(-20).max(20),
    pointsForTie: z.number().int().min(-20).max(20),
    pointsForNoResult: z.number().int().min(-20).max(20),
    pointsForLoss: z.number().int().min(-20).max(20),
    walkoverWinPoints: z.number().int().min(-20).max(20),
    walkoverLossPoints: z.number().int().min(-20).max(20),
    walkoverCountsAsPlayed: z.boolean(),
    qualificationPlaces: z.number().int().min(0).max(256),
    rankingPriority: z
      .array(z.enum(rankingKeys))
      .min(1)
      .max(rankingKeys.length)
      .refine((items) => new Set(items).size === items.length, 'Ranking keys must be unique.'),
  })
  .strict();

export const updateStandingsConfigSchema = standingsConfigSchema.partial();

export const confirmResultSchema = z
  .object({
    playerOfMatchId: z.uuid().optional().nullable(),
  })
  .strict();

export function parseStandingsConfig(value: unknown): StandingsConfig {
  return standingsConfigSchema.parse({
    ...defaultStandingsConfig,
    ...(value && typeof value === 'object' ? value : {}),
  });
}

export type UpdateStandingsConfig = z.infer<typeof updateStandingsConfigSchema>;
