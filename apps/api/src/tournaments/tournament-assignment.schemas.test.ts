import { describe, expect, it } from 'vitest';
import { tournamentAssignmentSchema } from './tournament.schemas.js';

const member = '3f1c2a5e-8b7d-4c1a-9e2f-0a1b2c3d4e5f';
const team = '00000000-0000-4000-8000-000000000001';

describe('tournamentAssignmentSchema', () => {
  it('requires a team for team managers', () => {
    expect(
      tournamentAssignmentSchema.safeParse({ organizationMemberId: member, type: 'TEAM_MANAGER' })
        .success,
    ).toBe(false);
    expect(
      tournamentAssignmentSchema.safeParse({
        organizationMemberId: member,
        type: 'TEAM_MANAGER',
        teamId: team,
      }).success,
    ).toBe(true);
  });

  it('rejects a team on other assignment types', () => {
    expect(
      tournamentAssignmentSchema.safeParse({
        organizationMemberId: member,
        type: 'SCORER',
        teamId: team,
      }).success,
    ).toBe(false);
    expect(
      tournamentAssignmentSchema.safeParse({ organizationMemberId: member, type: 'SCORER' })
        .success,
    ).toBe(true);
  });
});
