import { z } from 'zod';

const uuid = z.uuid();
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const page = z.coerce.number().int().min(1).max(100).default(1);
const pageSize = z.coerce.number().int().min(1).max(100).default(25);

export const listSchema = z.object({
  page,
  pageSize,
  search: z.string().trim().max(100).optional(),
});

export const teamSchema = z.object({
  name: z.string().trim().min(1).max(180),
  shortName: z.string().trim().max(40).optional().nullable(),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .max(100),
  primaryColor: color.optional().nullable(),
  secondaryColor: color.optional().nullable(),
  managerName: z.string().trim().max(180).optional().nullable(),
  managerEmail: z.email().optional().nullable(),
  managerPhone: z.string().trim().max(32).optional().nullable(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED']).optional(),
});

export const playerSchema = z.object({
  displayName: z.string().trim().min(1).max(180),
  nameBn: z.string().trim().max(180).optional().nullable(),
  dateOfBirth: z.coerce.date().optional().nullable(),
  nationality: z.string().trim().length(2).toUpperCase().optional().nullable(),
  externalRef: z.string().trim().max(100).optional().nullable(),
  contactEmail: z.email().optional().nullable(),
  contactPhone: z.string().trim().max(32).optional().nullable(),
  playingRoles: z.array(z.string().trim().min(1).max(80)).max(10).default([]),
  battingStyle: z.string().trim().max(80).optional().nullable(),
  bowlingStyle: z.string().trim().max(80).optional().nullable(),
  footballPosition: z.string().trim().max(80).optional().nullable(),
  privacy: z
    .object({
      showContact: z.boolean().default(false),
      showDateOfBirth: z.boolean().default(false),
    })
    .default({ showContact: false, showDateOfBirth: false }),
});

export const rosterSchema = z.object({
  teamId: uuid,
  playerId: uuid,
  jerseyNumber: z.number().int().min(0).max(999).optional().nullable(),
  shirtNumber: z.string().trim().max(12).optional().nullable(),
  roleLabel: z.string().trim().max(80).optional().nullable(),
  isCaptain: z.boolean().default(false),
  isViceCaptain: z.boolean().default(false),
  isWicketkeeper: z.boolean().default(false),
  startingEligible: z.boolean().default(true),
});

export const profileRosterSchema = z.object({
  teamId: uuid,
  profileCode: z
    .string()
    .trim()
    .regex(/^(CR|FB)-\d{6}$/i)
    .transform((value) => value.toUpperCase()),
  jerseyNumber: z.number().int().min(0).max(999).optional().nullable(),
  roleLabel: z.string().trim().max(80).optional().nullable(),
});

export const profileSearchSchema = z.object({
  q: z.string().trim().min(2).max(80),
  sport: z.enum(['cricket', 'football']).optional(),
});

export const registrationStatusSchema = z.object({
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN']),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export const venueSchema = z.object({
  name: z.string().trim().min(1).max(180),
  pitchFieldName: z.string().trim().max(180).optional().nullable(),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .max(100),
  address: z.string().trim().max(1000).optional().nullable(),
  city: z.string().trim().max(100).optional().nullable(),
  countryCode: z.string().trim().length(2).toUpperCase().default('BD'),
  timezone: z.string().trim().min(1).max(64).default('Asia/Dhaka'),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
});

export const officialSchema = z.object({
  displayName: z.string().trim().min(1).max(180),
  email: z.email().optional().nullable(),
  phone: z.string().trim().max(32).optional().nullable(),
  type: z.enum([
    'UMPIRE',
    'REFEREE',
    'ASSISTANT_REFEREE',
    'MATCH_COMMISSIONER',
    'SCORER',
    'STREAM_OPERATOR',
    'TIMEKEEPER',
    'OTHER',
  ]),
});

export const csvSchema = z.object({ csv: z.string().max(2_000_000) });

export type TeamInput = z.infer<typeof teamSchema>;
export type PlayerInput = z.infer<typeof playerSchema>;
export type RosterInput = z.infer<typeof rosterSchema>;
export type ProfileRosterInput = z.infer<typeof profileRosterSchema>;
export type ProfileSearchInput = z.infer<typeof profileSearchSchema>;
export type VenueInput = z.infer<typeof venueSchema>;
export type OfficialInput = z.infer<typeof officialSchema>;
