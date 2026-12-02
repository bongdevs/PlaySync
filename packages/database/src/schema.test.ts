import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { Prisma } from '@prisma/client';
import { describe, expect, it } from 'vitest';

const requiredModels = [
  'User',
  'UserSession',
  'EmailVerificationToken',
  'PasswordResetToken',
  'Organization',
  'OrganizationMember',
  'Role',
  'Permission',
  'OrganizationInvitation',
  'Sport',
  'Tournament',
  'TournamentSetting',
  'TournamentAssignment',
  'Venue',
  'Team',
  'Player',
  'TeamRoster',
  'Official',
  'Match',
  'MatchParticipant',
  'MatchAssignment',
  'MatchEvent',
  'MatchSnapshot',
  'OverlayAccess',
  'OverlaySession',
  'CricketMatchResult',
  'CricketTeamStanding',
  'CricketPlayerStatistic',
  'CricketTournamentOutcome',
  'AuditLog',
  'FileAsset',
  'Notification',
  'OutboxEvent',
  'EntitlementFeature',
  'EntitlementPlan',
  'TournamentEntitlement',
  'EntitlementUsageLedger',
] as const;

const tenantModels = [
  'OrganizationMember',
  'OrganizationInvitation',
  'Tournament',
  'TournamentSetting',
  'TournamentAssignment',
  'Venue',
  'Team',
  'Player',
  'TeamRoster',
  'Official',
  'Match',
  'MatchParticipant',
  'MatchAssignment',
  'MatchEvent',
  'MatchSnapshot',
  'OverlayAccess',
  'CricketMatchResult',
  'CricketTeamStanding',
  'CricketPlayerStatistic',
  'CricketTournamentOutcome',
  'FileAsset',
  'Notification',
  'OutboxEvent',
  'TournamentEntitlement',
  'EntitlementUsageLedger',
] as const;

describe('Prisma domain schema', () => {
  it('contains every Milestone 3 entity', () => {
    const names = Prisma.dmmf.datamodel.models.map((model) => model.name);
    expect(names).toEqual(expect.arrayContaining([...requiredModels]));
  });

  it('defines tournament-scoped entitlement history and an idempotent usage ledger', () => {
    const entitlement = Prisma.dmmf.datamodel.models.find(
      (model) => model.name === 'TournamentEntitlement',
    );
    const usage = Prisma.dmmf.datamodel.models.find(
      (model) => model.name === 'EntitlementUsageLedger',
    );
    expect(entitlement?.fields.map((field) => field.name)).toEqual(
      expect.arrayContaining([
        'tournamentId',
        'planId',
        'status',
        'startsAt',
        'expiresAt',
        'maxMatches',
        'entitlements',
        'supersedesId',
      ]),
    );
    expect(usage?.fields.map((field) => field.name)).toEqual(
      expect.arrayContaining([
        'tournamentId',
        'entitlementId',
        'matchId',
        'type',
        'matchDelta',
        'usedMatchesAfter',
        'idempotencyKey',
      ]),
    );
    expect(usage?.uniqueFields).toContainEqual(['entitlementId', 'matchId', 'type']);
  });

  it('requires direct organization ownership on tenant models', () => {
    for (const modelName of tenantModels) {
      const model = Prisma.dmmf.datamodel.models.find((candidate) => candidate.name === modelName);
      const organizationId = model?.fields.find((field) => field.name === 'organizationId');
      expect(organizationId, `${modelName}.organizationId`).toMatchObject({
        isRequired: true,
        type: 'String',
      });
    }
  });

  it('allows platform auth audits while retaining organization scope for tenant actions', () => {
    const audit = Prisma.dmmf.datamodel.models.find((model) => model.name === 'AuditLog');
    expect(audit?.fields.find((field) => field.name === 'organizationId')).toMatchObject({
      isRequired: false,
      type: 'String',
    });
  });

  it('defines tournament core fields, global public slug uniqueness, and assignments', () => {
    const tournament = Prisma.dmmf.datamodel.models.find((model) => model.name === 'Tournament');
    expect(tournament?.fields.map((field) => field.name)).toEqual(
      expect.arrayContaining([
        'organizerName',
        'countryCode',
        'city',
        'defaultVenueId',
        'logoFileId',
        'coverFileId',
        'rulesFileId',
        'registrationOpensAt',
        'registrationClosesAt',
        'publicContactEmail',
        'publicContactPhone',
        'publicWebsiteUrl',
        'sponsorInfo',
        'publicSettings',
      ]),
    );
    expect(tournament?.uniqueFields).toContainEqual(['slug']);

    const assignment = Prisma.dmmf.datamodel.models.find(
      (model) => model.name === 'TournamentAssignment',
    );
    expect(assignment?.fields.map((field) => field.name)).toEqual(
      expect.arrayContaining(['organizationId', 'tournamentId', 'organizationMemberId', 'type']),
    );
  });

  it('defines the complete append-oriented event contract', () => {
    const event = Prisma.dmmf.datamodel.models.find((model) => model.name === 'MatchEvent');
    const fields = event?.fields.map((field) => field.name);

    expect(fields).toEqual(
      expect.arrayContaining([
        'matchId',
        'sequence',
        'commandId',
        'eventType',
        'eventVersion',
        'sportCode',
        'actorType',
        'actorUserId',
        'payload',
        'occurredAt',
        'createdAt',
        'idempotencyKey',
      ]),
    );
    expect(event?.uniqueFields).toEqual(
      expect.arrayContaining([
        ['matchId', 'sequence'],
        ['matchId', 'commandId'],
        ['matchId', 'idempotencyKey'],
      ]),
    );
  });

  it('defines reusable participants and tournament-scoped roster policy', () => {
    const team = Prisma.dmmf.datamodel.models.find((model) => model.name === 'Team');
    const player = Prisma.dmmf.datamodel.models.find((model) => model.name === 'Player');
    const roster = Prisma.dmmf.datamodel.models.find((model) => model.name === 'TeamRoster');
    const registration = Prisma.dmmf.datamodel.models.find(
      (model) => model.name === 'TournamentTeamRegistration',
    );
    expect(team?.fields.map((field) => field.name)).toEqual(
      expect.arrayContaining(['primaryColor', 'secondaryColor', 'managerName', 'status']),
    );
    expect(player?.fields.map((field) => field.name)).toEqual(
      expect.arrayContaining(['profilePhotoFileId', 'playingRoles', 'privacy', 'footballPosition']),
    );
    expect(roster?.fields.map((field) => field.name)).toEqual(
      expect.arrayContaining([
        'jerseyNumber',
        'isCaptain',
        'isViceCaptain',
        'isWicketkeeper',
        'startingEligible',
      ]),
    );
    expect(registration?.uniqueFields).toContainEqual(['tournamentId', 'teamId']);
  });

  it('keeps snapshots as JSON projections and match state versioned', () => {
    const match = Prisma.dmmf.datamodel.models.find((model) => model.name === 'Match');
    const snapshot = Prisma.dmmf.datamodel.models.find((model) => model.name === 'MatchSnapshot');

    expect(match?.fields.find((field) => field.name === 'version')).toMatchObject({
      type: 'Int',
      hasDefaultValue: true,
    });
    expect(snapshot?.fields.find((field) => field.name === 'state')).toMatchObject({
      type: 'Json',
      isRequired: true,
    });
    expect(match?.fields.map((field) => field.name)).not.toEqual(
      expect.arrayContaining(['score', 'homeScore', 'awayScore', 'calculatedScore']),
    );
  });

  it('stores only hashed, revocable overlay credentials and minimal sessions', () => {
    const access = Prisma.dmmf.datamodel.models.find((model) => model.name === 'OverlayAccess');
    const session = Prisma.dmmf.datamodel.models.find((model) => model.name === 'OverlaySession');
    expect(access?.fields.map((field) => field.name)).toEqual(
      expect.arrayContaining([
        'tokenHash',
        'tokenHint',
        'enabled',
        'expiresAt',
        'configuration',
        'rotatedAt',
        'revokedAt',
      ]),
    );
    expect(access?.fields.map((field) => field.name)).not.toContain('token');
    expect(session?.fields.map((field) => field.name)).not.toEqual(
      expect.arrayContaining(['ipAddress', 'userAgent']),
    );
  });

  it('stores rebuildable cricket projections without accepting totals on match results', () => {
    const result = Prisma.dmmf.datamodel.models.find(
      (model) => model.name === 'CricketMatchResult',
    );
    const standing = Prisma.dmmf.datamodel.models.find(
      (model) => model.name === 'CricketTeamStanding',
    );
    const player = Prisma.dmmf.datamodel.models.find(
      (model) => model.name === 'CricketPlayerStatistic',
    );
    expect(result?.fields.map((field) => field.name)).toEqual(
      expect.arrayContaining([
        'matchId',
        'outcome',
        'winnerTeamId',
        'playerOfMatchId',
        'sourceSequence',
        'confirmedById',
      ]),
    );
    expect(result?.fields.map((field) => field.name)).not.toEqual(
      expect.arrayContaining(['runsFor', 'runsAgainst', 'points', 'netRunRate']),
    );
    expect(standing?.fields.map((field) => field.name)).toEqual(
      expect.arrayContaining([
        'points',
        'legalBallsFor',
        'legalBallsAgainst',
        'netRunRate',
        'projectionVersion',
      ]),
    );
    expect(player?.fields.map((field) => field.name)).toEqual(
      expect.arrayContaining([
        'runs',
        'wickets',
        'maidens',
        'catches',
        'stumpings',
        'runOuts',
        'projectionVersion',
      ]),
    );
  });

  it('ships database checks and claim-oriented outbox indexing', () => {
    const migrationPath = fileURLToPath(
      new URL('../prisma/migrations/20260723160000_core_domain/migration.sql', import.meta.url),
    );
    const migration = readFileSync(migrationPath, 'utf8');

    expect(migration).toContain('MatchEvent_sequence_positive_check');
    expect(migration).toContain('MatchAssignment_exactly_one_assignee_check');
    expect(migration).toContain('OutboxEvent_claimable_idx');
    expect(migration).toContain('MatchParticipant_named_side_key');
  });
});
