import { describe, expect, it } from 'vitest';
import {
  detectConflicts,
  groupQualification,
  knockout,
  preserveManualFixtures,
  roundRobin,
} from './index.js';

describe('deterministic fixture generation', () => {
  it('generates even and odd round robin schedules', () => {
    expect(roundRobin(['A', 'B', 'C', 'D'])).toHaveLength(6);
    expect(roundRobin(['A', 'B', 'C', 'D', 'E'])).toHaveLength(10);
  });

  it('generates a double round robin with reversed return fixtures', () => {
    const fixtures = roundRobin(['A', 'B', 'C'], true);

    expect(fixtures).toHaveLength(6);
    expect(fixtures.slice(3).every((fixture) => fixture.roundLabel.includes('return'))).toBe(true);
  });

  it('generates four-team knockout and byes for non-power-of-two fields', () => {
    expect(knockout(['A', 'B', 'C', 'D'])).toHaveLength(3);
    expect(knockout(['A', 'B', 'C', 'D', 'E'])).toHaveLength(4);
  });

  it('maps group qualifiers deterministically', () => {
    expect(
      groupQualification(
        {
          B: ['B1', 'B2'],
          A: ['A1', 'A2'],
        },
        1,
      ),
    ).toEqual(['A:A1', 'B:B1']);
  });

  it('detects team and venue conflicts and preserves manual edits', () => {
    const fixtures = roundRobin(['A', 'B', 'C', 'D']);

    const scheduled = fixtures.map((fixture, index) => ({
      ...fixture,
      venueId: 'venue-1',
      ...(index < 2 ? { scheduledAt: '2026-07-24T10:00:00.000Z' } : {}),
    }));

    expect(detectConflicts(scheduled)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'VENUE_OVERLAP',
        }),
      ]),
    );

    const originalFixture = fixtures.at(0);

    if (!originalFixture) {
      throw new Error('Expected the fixture generator to return at least one fixture.');
    }

    const edited = {
      ...originalFixture,
      scheduledAt: '2026-07-25T10:00:00.000Z',
    };

    const preservedFixtures = preserveManualFixtures(fixtures, [edited]);
    const preservedFixture = preservedFixtures.at(0);

    if (!preservedFixture) {
      throw new Error('Expected one preserved fixture.');
    }

    expect(preservedFixture.scheduledAt).toBe(edited.scheduledAt);
  });
});
