import { z } from 'zod';

export const pageSchema = z.coerce.number().int().min(1).default(1);
export const pageSizeSchema = z.coerce.number().int().min(1).max(100).default(25);
export const searchSchema = z.string().trim().max(160).default('');
export const uuidSchema = z.uuid();

export const reauthenticateSchema = z.object({
  password: z.string().min(8).max(200),
});

export const reasonSchema = z.object({
  reason: z.string().trim().min(10).max(1000),
});

export const supportAccessSchema = reasonSchema.extend({
  organizationId: uuidSchema,
  tournamentId: uuidSchema.optional(),
  durationMinutes: z.number().int().min(5).max(120),
});

export const supportNoteSchema = z.object({
  organizationId: uuidSchema,
  tournamentId: uuidSchema.optional(),
  subjectType: z.string().trim().min(2).max(80),
  subjectId: uuidSchema.optional(),
  body: z.string().trim().min(2).max(5000),
  internalOnly: z.boolean().default(true),
});

export const couponSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(3)
      .max(40)
      .regex(/^[A-Z0-9_-]+$/i),
    description: z.string().trim().max(300).optional(),
    discountType: z.enum(['PERCENT', 'FIXED']),
    discountValue: z.number().int().positive(),
    currency: z.string().trim().length(3).default('USD'),
    maxRedemptions: z.number().int().positive().optional(),
    validFrom: z.coerce.date().optional(),
    validUntil: z.coerce.date().optional(),
    enabled: z.boolean().default(true),
  })
  .superRefine((input, context) => {
    if (input.discountType === 'PERCENT' && input.discountValue > 100) {
      context.addIssue({
        code: 'custom',
        path: ['discountValue'],
        message: 'Percentage discounts cannot exceed 100.',
      });
    }
  });

export const featureFlagSchema = z.object({
  key: z
    .string()
    .trim()
    .min(3)
    .max(80)
    .regex(/^[a-z0-9_.-]+$/),
  description: z.string().trim().max(500),
  enabled: z.boolean(),
  rules: z.record(z.string(), z.unknown()).default({}),
});

export const announcementSchema = z.object({
  title: z.string().trim().min(3).max(160),
  body: z.string().trim().min(3).max(5000),
  audience: z.string().trim().min(2).max(80),
  status: z.enum(['DRAFT', 'PUBLISHED']),
  startsAt: z.coerce.date().optional(),
  endsAt: z.coerce.date().optional(),
});

export const reviewSchema = reasonSchema.extend({
  decision: z.enum(['APPROVED', 'REJECTED']),
});

export const refundSchema = reasonSchema.extend({
  amountMinor: z.number().int().positive(),
});

export const entitlementExtensionSchema = reasonSchema.extend({
  days: z.number().int().min(1).max(730),
});
