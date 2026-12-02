import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const sports = [
  {
    id: '30fa84d6-707c-4f5c-a3de-0360c8361c57',
    code: 'cricket',
    name: 'Cricket',
    nameBn: 'ক্রিকেট',
    moduleKey: '@playsync/cricket-engine',
    rulesVersion: 1,
    configuration: {
      scoringMode: 'BALL_BY_BALL',
      participantKind: 'TEAM',
    },
  },
  {
    id: '9bfbbf8e-f579-4b83-b6b2-fbc41b572580',
    code: 'football',
    name: 'Football',
    nameBn: 'ফুটবল',
    moduleKey: '@playsync/football-engine',
    rulesVersion: 1,
    configuration: {
      scoringMode: 'TIMELINE',
      participantKind: 'TEAM',
    },
  },
] as const;

const permissions = [
  ['organization.read', 'View organization profile and own membership.'],
  ['organization.update', 'Update organization profile.'],
  ['members.read', 'View organization members.'],
  ['members.manage', 'Invite, remove, and change member roles.'],
  ['tournaments.read', 'View private organization tournaments.'],
  ['tournaments.manage', 'Create and edit non-completed tournaments.'],
  ['tournaments.publish', 'Publish and transition tournaments.'],
  ['tournaments.assign', 'Manage tournament-level member assignments.'],
  ['tournaments.manage_completed', 'Edit completed tournaments.'],
  ['participants.read', 'View teams, players, rosters, venues, and officials.'],
  ['participants.manage', 'Manage teams, players, rosters, venues, officials, and imports.'],
  ['fixtures.read', 'View tournament fixtures and calendars.'],
  ['fixtures.manage', 'Create and edit tournament matches and assignments.'],
  ['fixtures.generate', 'Generate and regenerate tournament fixtures.'],
  [
    'rosters.manage_assigned',
    'Maintain the roster and profile of teams the member is assigned to manage.',
  ],
  ['matches.score', 'Score matches; members without fixtures.manage need a scorer assignment.'],
  ['overlays.manage', 'Issue, rotate, disable, and configure read-only broadcast overlays.'],
  ['statistics.read', 'View private cricket standings and statistics.'],
  ['statistics.manage', 'Configure standings, confirm results, and complete tournaments.'],
  ['statistics.rebuild', 'Administratively rebuild cricket projections from source events.'],
] as const;

const allPermissionCodes = permissions.map(([code]) => code);
const roles = [
  ['OWNER', 'Owner', allPermissionCodes],
  [
    'ADMIN',
    'Administrator',
    allPermissionCodes.filter((code) => code !== 'tournaments.manage_completed'),
  ],
  [
    'TOURNAMENT_MANAGER',
    'Tournament manager',
    [
      'organization.read',
      'members.read',
      'tournaments.read',
      'tournaments.manage',
      'tournaments.publish',
      'tournaments.assign',
      'participants.read',
      'participants.manage',
      'fixtures.read',
      'fixtures.manage',
      'fixtures.generate',
      'matches.score',
      'overlays.manage',
      'statistics.read',
      'statistics.manage',
    ],
  ],
  [
    'SCORER',
    'Scorer',
    [
      'organization.read',
      'tournaments.read',
      'participants.read',
      'fixtures.read',
      'matches.score',
      'statistics.read',
    ],
  ],
  [
    'STREAM_OPERATOR',
    'Stream operator',
    ['organization.read', 'tournaments.read', 'fixtures.read', 'overlays.manage'],
  ],
  [
    'TEAM_MANAGER',
    'Team manager',
    [
      'organization.read',
      'tournaments.read',
      'participants.read',
      'rosters.manage_assigned',
      'statistics.read',
    ],
  ],
  ['VIEWER', 'Viewer', ['organization.read', 'tournaments.read', 'statistics.read']],
] as const;

async function seed() {
  for (const sport of sports) {
    await prisma.sport.upsert({
      where: { code: sport.code },
      create: sport,
      update: {
        name: sport.name,
        nameBn: sport.nameBn,
        moduleKey: sport.moduleKey,
        rulesVersion: sport.rulesVersion,
        configuration: sport.configuration,
        status: 'ACTIVE',
      },
    });
  }

  for (const [code, description] of permissions) {
    await prisma.permission.upsert({
      where: { code },
      create: { code, description },
      update: { description },
    });
  }

  for (const [code, name, rolePermissions] of roles) {
    const existingRole = await prisma.role.findFirst({
      where: { organizationId: null, code },
    });
    const role = existingRole
      ? await prisma.role.update({
          where: { id: existingRole.id },
          data: { name, isSystem: true, deletedAt: null },
        })
      : await prisma.role.create({
          data: {
            organizationId: null,
            code,
            name,
            description: `PlaySync system role: ${name}`,
            isSystem: true,
          },
        });
    await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
    const matching = await prisma.permission.findMany({
      where: { code: { in: [...rolePermissions] } },
      select: { id: true },
    });
    await prisma.rolePermission.createMany({
      data: matching.map(({ id }) => ({ roleId: role.id, permissionId: id })),
      skipDuplicates: true,
    });
  }

  for (const flag of [
    {
      key: 'support_access_enabled',
      description: 'Allow audited, reason-required, time-limited support access grants.',
      enabled: true,
    },
    {
      key: 'manual_payment_review',
      description: 'Allow separately authorized platform administrators to review local payments.',
      enabled: true,
    },
    {
      key: 'system_announcements',
      description: 'Allow platform announcements to be drafted and published.',
      enabled: true,
    },
  ]) {
    await prisma.featureFlag.upsert({
      where: { key: flag.key },
      create: { ...flag, rules: {} },
      update: { description: flag.description },
    });
  }
}

await seed()
  .catch((error: unknown) => {
    console.error('PlaySync seed failed.', error);
    throw error;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
