import { overlayConfigSchema } from '@playsync/overlay-sdk';
import { z } from 'zod';

export const issueOverlaySchema = z.object({
  expiresAt: z.coerce.date().nullable().optional(),
});

export const updateOverlaySchema = z.object({
  enabled: z.boolean().optional(),
  expiresAt: z.coerce.date().nullable().optional(),
  configuration: overlayConfigSchema.partial().optional(),
});

export const previewEventSchema = z.object({
  eventType: z.enum(['FOUR', 'SIX', 'WICKET', 'MILESTONE', 'MATCH_RESULT']),
  label: z.string().trim().min(1).max(120).optional(),
});
