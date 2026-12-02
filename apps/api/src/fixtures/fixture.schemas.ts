import { z } from 'zod';

const uuid = z.uuid();
export const formatSchema = z.enum([
  'SINGLE_MATCH',
  'CUSTOM_SERIES',
  'SINGLE_ROUND_ROBIN',
  'DOUBLE_ROUND_ROBIN',
  'SINGLE_ELIMINATION',
  'GROUPS_KNOCKOUT',
  'CUSTOM',
]);
export const listSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(100).optional(),
});
export const matchSchema = z.object({
  code: z.string().trim().min(1).max(80),
  name: z.string().trim().max(180).optional().nullable(),
  roundLabel: z.string().trim().max(100).optional().nullable(),
  homeTeamId: uuid,
  awayTeamId: uuid,
  scheduledAt: z.coerce.date().optional().nullable(),
  venueId: uuid.optional().nullable(),
  visibility: z.enum(['PRIVATE', 'UNLISTED', 'PUBLIC']).default('PRIVATE'),
});
export const generateSchema = z.object({
  format: formatSchema,
  teamIds: z.array(uuid).min(2).max(256),
  startAt: z.coerce.date().optional().nullable(),
  intervalMinutes: z.number().int().min(1).max(10080).default(120),
  venueIds: z.array(uuid).max(50).default([]),
  confirmRegeneration: z.boolean().default(false),
});
export const rescheduleSchema = z.object({
  startAt: z.coerce.date(),
  intervalMinutes: z.number().int().min(1).max(10080),
  venueIds: z.array(uuid).max(50).default([]),
});
export const updateSchema = matchSchema
  .partial()
  .extend({
    status: z
      .enum(['DRAFT', 'SCHEDULED', 'READY', 'POSTPONED', 'ABANDONED', 'CANCELLED'])
      .optional(),
    postponedReason: z.string().trim().max(500).optional().nullable(),
    cancelledReason: z.string().trim().max(500).optional().nullable(),
    walkoverTeamId: uuid.optional().nullable(),
  })
  .superRefine((data, ctx) => {
    if (data.status === 'CANCELLED') {
      const reason = data.cancelledReason;
      if (!reason || (typeof reason === 'string' && reason.trim() === ''))
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['cancelledReason'],
          message: 'Cancelled matches require a reason.',
        });
    }
    if (data.status === 'POSTPONED') {
      const reason = data.postponedReason;
      if (!reason || (typeof reason === 'string' && reason.trim() === ''))
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['postponedReason'],
          message: 'Postponed matches require a reason.',
        });
    }
  });
export type MatchInput = z.infer<typeof matchSchema>;
export type GenerateInput = z.infer<typeof generateSchema>;
export type RescheduleInput = z.infer<typeof rescheduleSchema>;
