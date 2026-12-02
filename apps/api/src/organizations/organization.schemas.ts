import { z } from 'zod';

export const organizationIdSchema = z.uuid();
export const createOrganizationSchema = z.object({
  name: z.string().trim().min(2).max(180),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  locale: z.literal('en').default('en'),
  timezone: z.string().trim().min(3).max(64).default('Asia/Dhaka'),
});
export const updateOrganizationSchema = createOrganizationSchema
  .pick({ name: true, locale: true, timezone: true })
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'Provide at least one field.');
export const inviteMemberSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(320),
  roleCode: z.enum([
    'OWNER',
    'ADMIN',
    'TOURNAMENT_MANAGER',
    'SCORER',
    'STREAM_OPERATOR',
    'TEAM_MANAGER',
    'VIEWER',
  ]),
});
export const changeRoleSchema = z.object({ roleCode: inviteMemberSchema.shape.roleCode });
export const transferOwnershipSchema = z.object({
  memberId: z.uuid(),
  password: z.string().min(1).max(256),
});
export const switchOrganizationSchema = z.object({ organizationId: z.uuid() });
