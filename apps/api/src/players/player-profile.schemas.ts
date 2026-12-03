import { z } from 'zod';

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null)
    .nullable()
    .optional();

/** Digits with an optional leading + and spaces or dashes, e.g. +880 1712-345678. */
const phone = z
  .string()
  .trim()
  .max(32)
  .transform((value) => value || null)
  .pipe(
    z
      .string()
      .regex(/^\+?[\d\s-]{6,20}$/, 'Enter a phone number using digits only.')
      .nullable(),
  )
  .nullable()
  .optional();

export const cricketRoles = ['BATTER', 'BOWLER', 'ALL_ROUNDER', 'WICKETKEEPER'] as const;
export const footballRoles = ['GOALKEEPER', 'DEFENDER', 'MIDFIELDER', 'FORWARD'] as const;

const profileFields = {
  displayName: z.string().trim().min(2).max(120),
  nameBn: optionalText(120),
  city: optionalText(80),
  country: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{2}$/)
    .transform((value) => value.toUpperCase())
    .nullable()
    .optional(),
  birthYear: z
    .number()
    .int()
    .min(1930)
    .max(new Date().getFullYear() - 5)
    .nullable()
    .optional(),
  bio: optionalText(500),
  primaryRole: z
    .enum([...cricketRoles, ...footballRoles])
    .nullable()
    .optional(),
  battingStyle: z.enum(['RIGHT_HAND', 'LEFT_HAND']).nullable().optional(),
  bowlingStyle: optionalText(60),
  preferredFoot: z.enum(['RIGHT', 'LEFT', 'BOTH']).nullable().optional(),
  preferredNumber: z.number().int().min(0).max(999).nullable().optional(),
  contactPhone: phone,
  contactWhatsapp: phone,
  contactEmail: z
    .string()
    .trim()
    .max(160)
    .transform((value) => value || null)
    .pipe(z.string().email('Enter a valid email address.').nullable())
    .nullable()
    .optional(),
  facebookUrl: z
    .string()
    .trim()
    .max(300)
    .transform((value) => {
      if (!value) return null;
      // Accept "facebook.com/name", "fb.com/name" or just the username.
      if (/^https?:\/\//i.test(value)) return value;
      if (/^(www\.|m\.)?(facebook|fb)\.com\//i.test(value)) return `https://${value}`;
      return `https://facebook.com/${value.replace(/^@/, '')}`;
    })
    .pipe(
      z
        .string()
        .regex(
          /^https:\/\/(www\.|m\.)?(facebook|fb)\.com\/[^\s]+$/i,
          'Enter a Facebook profile link.',
        )
        .nullable(),
    )
    .nullable()
    .optional(),
};

export const createProfileSchema = z
  .object({ sport: z.enum(['cricket', 'football']), ...profileFields })
  .refine(
    (value) =>
      !value.primaryRole ||
      (value.sport === 'cricket'
        ? (cricketRoles as readonly string[]).includes(value.primaryRole)
        : (footballRoles as readonly string[]).includes(value.primaryRole)),
    { message: 'Choose a role for this sport.', path: ['primaryRole'] },
  );
export const updateProfileSchema = z.object(profileFields).partial();

export const publicSearchSchema = z.object({
  q: z.string().trim().max(80).optional(),
  sport: z.enum(['cricket', 'football']).optional(),
  page: z.coerce.number().int().min(1).max(500).default(1),
  pageSize: z.coerce.number().int().min(1).max(48).default(24),
});

export const profileCodeSchema = z
  .string()
  .trim()
  .regex(/^(CR|FB)-\d{6}$/i)
  .transform((value) => value.toUpperCase());

export type CreateProfileInput = z.infer<typeof createProfileSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type PublicSearchInput = z.infer<typeof publicSearchSchema>;
