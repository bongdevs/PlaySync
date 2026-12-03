export type Membership = { id: string; name: string; slug: string; roles: string[] };
export type CurrentUser = {
  id: string;
  email: string;
  displayName: string;
  memberships: Membership[];
  activeOrganizationId: string | null;
};
export type Sport = { id: string; code: string; name: string; nameBn: string | null };
export type VenueOption = { id: string; name: string; city: string | null };
export type Tournament = {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  description: string | null;
  organizerName: string | null;
  status: string;
  visibility: string;
  locale: string;
  timezone: string;
  countryCode: string;
  city: string | null;
  defaultVenueId: string | null;
  startsAt: string | null;
  endsAt: string | null;
  registrationOpensAt: string | null;
  registrationClosesAt: string | null;
  publicContactEmail: string | null;
  publicContactPhone: string | null;
  publicWebsiteUrl: string | null;
  sponsorInfo: Array<{ name: string; websiteUrl?: string | null; logoFileId?: string | null }>;
  publicSettings: { showSponsors?: boolean; showContact?: boolean; showSchedule?: boolean };
  publishedAt: string | null;
  logoFileId: string | null;
  coverFileId: string | null;
  rulesFileId: string | null;
  sport: Sport;
  defaultVenue: { id: string; name: string; city: string | null } | null;
  assignments?: Assignment[];
};
export type Assignment = {
  id: string;
  type: string;
  team?: { id: string; name: string } | null;
  member: {
    id: string;
    user: { id: string; displayName: string; email: string };
  };
};
export type Member = {
  id: string;
  user: { id: string; displayName: string; email: string };
};
