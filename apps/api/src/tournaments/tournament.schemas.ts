import { z } from 'zod';

const optionalDate = z
  .union([z.iso.datetime({ offset: true }), z.literal(''), z.null()])
  .optional()
  .transform((value) => (value ? new Date(value) : null));
const optionalUrl = z.union([z.url().max(500), z.literal(''), z.null()]).optional();
const optionalEmail = z.union([z.email().max(320), z.literal(''), z.null()]).optional();
const optionalText = (max: number) =>
  z.union([z.string().trim().max(max), z.literal(''), z.null()]).optional();

const sponsorSchema = z.object({
  name: z.string().trim().min(1).max(160),
  websiteUrl: optionalUrl,
  /** Uploaded through POST …/assets/sponsor; shown on the public page and OBS overlays. */
  logoFileId: z.uuid().nullable().optional(),
});

export const tournamentFieldsSchema = z.object({
  name: z.string().trim().min(2).max(180),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(3)
    .max(100)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  sportCode: z.string().trim().toLowerCase().min(2).max(40),
  description: optionalText(10_000),
  organizerName: optionalText(180),
  timezone: z.string().trim().min(3).max(64).default('Asia/Dhaka'),
  countryCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/)
    .default('BD'),
  city: optionalText(100),
  defaultVenueId: z.union([z.uuid(), z.literal(''), z.null()]).optional(),
  startsAt: optionalDate,
  endsAt: optionalDate,
  registrationOpensAt: optionalDate,
  registrationClosesAt: optionalDate,
  visibility: z.enum(['PRIVATE', 'UNLISTED', 'PUBLIC']).default('PRIVATE'),
  locale: z.literal('en').default('en'),
  publicContactEmail: optionalEmail,
  publicContactPhone: optionalText(40),
  publicWebsiteUrl: optionalUrl,
  sponsorInfo: z.array(sponsorSchema).max(30).default([]),
  publicSettings: z
    .object({
      showSponsors: z.boolean().default(true),
      showContact: z.boolean().default(true),
      showSchedule: z.boolean().default(true),
    })
    .default({ showSponsors: true, showContact: true, showSchedule: true }),
});

export const createTournamentSchema = tournamentFieldsSchema;
export const updateTournamentSchema = tournamentFieldsSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'Provide at least one field.');
export const duplicateTournamentSchema = z.object({
  name: z.string().trim().min(2).max(180),
  slug: tournamentFieldsSchema.shape.slug,
});
export const transitionTournamentSchema = z.object({
  status: z.enum([
    'DRAFT',
    'REGISTRATION',
    'SCHEDULED',
    'ACTIVE',
    'COMPLETED',
    'ARCHIVED',
    'SUSPENDED',
  ]),
});
export const tournamentAssignmentSchema = z
  .object({
    organizationMemberId: z.uuid(),
    type: z.enum(['MANAGER', 'SCORER', 'STREAM_OPERATOR', 'TEAM_MANAGER', 'VIEWER']),
    teamId: z.uuid().optional().nullable(),
  })
  .refine((input) => (input.type === 'TEAM_MANAGER') === Boolean(input.teamId), {
    message: 'Team manager assignments need a team; other assignments must not have one.',
    path: ['teamId'],
  });
export const tournamentListQuerySchema = z.object({
  status: transitionTournamentSchema.shape.status.optional(),
});
export const slugQuerySchema = z.object({
  slug: tournamentFieldsSchema.shape.slug,
});

export type CreateTournamentInput = z.infer<typeof createTournamentSchema>;
export type UpdateTournamentInput = z.infer<typeof updateTournamentSchema>;
export type TournamentAssignmentInput = z.infer<typeof tournamentAssignmentSchema>;
