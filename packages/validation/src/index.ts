import { z } from 'zod';

const dependencyStatusSchema = z.object({
  status: z.enum(['up', 'down']),
  latencyMs: z.number().nonnegative(),
  message: z.string().optional(),
});

export const healthResponseSchema = z.object({
  service: z.literal('playsync-api'),
  status: z.enum(['ok', 'degraded']),
  timestamp: z.iso.datetime(),
  dependencies: z.object({
    database: dependencyStatusSchema,
    valkey: dependencyStatusSchema,
  }),
});
