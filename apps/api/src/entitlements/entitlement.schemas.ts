import { ENTITLEMENT_KEYS } from '@playsync/billing-engine';
import { z } from 'zod';

const values = z
  .partialRecord(
    z.enum(ENTITLEMENT_KEYS),
    z.union([z.boolean(), z.number().int().nonnegative(), z.null()]),
  )
  .default({});

export const updatePlanSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(500).nullable().optional(),
    maxMatches: z.number().int().positive().nullable().optional(),
    validityDays: z.number().int().min(1).max(3650).optional(),
    entitlements: values.optional(),
    enabled: z.boolean().optional(),
    sortOrder: z.number().int().min(0).max(10000).optional(),
  })
  .strict();

export const updateFeatureSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().min(2).max(500).optional(),
    enabled: z.boolean().optional(),
  })
  .strict();

export const upgradePreviewSchema = z.object({ planId: z.uuid() }).strict();
export const upgradeSchema = z
  .object({ planId: z.uuid(), idempotencyKey: z.string().trim().min(8).max(120) })
  .strict();
export const extensionSchema = z
  .object({
    days: z.number().int().min(1).max(3650),
    idempotencyKey: z.string().trim().min(8).max(120),
  })
  .strict();

export type UpdatePlanInput = z.infer<typeof updatePlanSchema>;
export type UpdateFeatureInput = z.infer<typeof updateFeatureSchema>;
