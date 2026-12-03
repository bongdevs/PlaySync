import { overlayConfigSchema } from '@playsync/overlay-sdk';
import { z } from 'zod';

export const issueOverlaySchema = z.object({
  expiresAt: z.coerce.date().nullable().optional(),
});

/**
 * The same fields as the overlay configuration, all optional and without defaults, so a PATCH
 * that changes one setting (say, the graphic on air) leaves every other setting as it was.
 * `.partial()` alone would fill the missing fields with their defaults.
 */
const configurationPatchSchema = z.object(
  Object.fromEntries(
    Object.entries(overlayConfigSchema.shape).map(([key, field]) => [
      key,
      (field as unknown as z.ZodDefault<z.ZodType>).unwrap().optional(),
    ]),
  ),
);

export const updateOverlaySchema = z.object({
  enabled: z.boolean().optional(),
  expiresAt: z.coerce.date().nullable().optional(),
  configuration: configurationPatchSchema.optional(),
});

export const cueOverlaySchema = z.object({
  eventType: z.enum([
    'FOUR',
    'SIX',
    'WICKET',
    'FIFTY',
    'HUNDRED',
    'MATCH_RESULT',
    'GOAL',
    'YELLOW_CARD',
    'RED_CARD',
    'SUBSTITUTION',
  ]),
});

export const previewEventSchema = z.object({
  eventType: z.enum(['FOUR', 'SIX', 'WICKET', 'MILESTONE', 'MATCH_RESULT']),
  label: z.string().trim().min(1).max(120).optional(),
});
