import { z } from 'zod';

export const notificationListSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  unreadOnly: z.coerce.boolean().default(false),
});

export const notificationPreferencesSchema = z
  .object({
    emailEnabled: z.boolean(),
    inAppEnabled: z.boolean(),
  })
  .strict();
