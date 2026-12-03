import { z } from 'zod';

export const footballSettingsSchema = z
  .object({
    playersPerSide: z.number().int().min(3).max(11),
    regulationMinutes: z.number().int().min(2).max(240),
    halfMinutes: z.number().int().min(1).max(120),
    extraTimeEnabled: z.boolean(),
    extraTimeMinutes: z.number().int().min(2).max(120),
    penaltyShootoutEnabled: z.boolean(),
    substitutionLimit: z.number().int().min(0).max(20),
    squadLimit: z.number().int().min(3).max(50),
    pointsForWin: z.number().int().min(-20).max(20),
    pointsForDraw: z.number().int().min(-20).max(20),
    pointsForLoss: z.number().int().min(-20).max(20),
    rankingRules: z
      .array(z.enum(['POINTS', 'GOAL_DIFFERENCE', 'GOALS_FOR', 'WINS', 'NAME']))
      .min(1)
      .max(5)
      .refine((rules) => new Set(rules).size === rules.length, 'Ranking rules must be unique.'),
    yellowCardsForSuspension: z.number().int().min(1).max(20),
    redCardSuspensionMatches: z.number().int().min(1).max(20),
  })
  .partial()
  .strict()
  .refine(
    (settings) =>
      settings.regulationMinutes === undefined ||
      settings.halfMinutes === undefined ||
      settings.regulationMinutes === settings.halfMinutes * 2,
    'halfMinutes must be half of regulationMinutes.',
  );

export type FootballSettingsInput = z.infer<typeof footballSettingsSchema>;
