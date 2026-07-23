import { describe, expect, it } from 'vitest';
import {
  canTransitionTournament,
  isReservedTournamentSlug,
  PUBLIC_TOURNAMENT_PROJECTION,
} from '../src/tournaments/tournament.rules.js';

describe('tournament lifecycle rules', () => {
  it('permits the documented forward lifecycle', () => {
    expect(canTransitionTournament('DRAFT', 'REGISTRATION')).toBe(true);
    expect(canTransitionTournament('REGISTRATION', 'SCHEDULED')).toBe(true);
    expect(canTransitionTournament('SCHEDULED', 'ACTIVE')).toBe(true);
    expect(canTransitionTournament('ACTIVE', 'COMPLETED')).toBe(true);
    expect(canTransitionTournament('COMPLETED', 'ARCHIVED')).toBe(true);
  });

  it('keeps completed and archived tournaments from returning to editable states', () => {
    expect(canTransitionTournament('COMPLETED', 'ACTIVE')).toBe(false);
    expect(canTransitionTournament('ARCHIVED', 'DRAFT')).toBe(false);
    expect(canTransitionTournament('ACTIVE', 'DRAFT')).toBe(false);
  });

  it('reserves application routes while allowing ordinary public slugs', () => {
    expect(isReservedTournamentSlug('admin')).toBe(true);
    expect(isReservedTournamentSlug('tournaments')).toBe(true);
    expect(isReservedTournamentSlug('dhaka-community-cup')).toBe(false);
  });

  it('allowlists public fields without tenant or internal settings data', () => {
    expect(PUBLIC_TOURNAMENT_PROJECTION).toMatchObject({
      name: true,
      sport: { select: { code: true, name: true } },
      publicSettings: true,
    });
    expect(PUBLIC_TOURNAMENT_PROJECTION).not.toHaveProperty('organizationId');
    expect(PUBLIC_TOURNAMENT_PROJECTION).not.toHaveProperty('setting');
    expect(PUBLIC_TOURNAMENT_PROJECTION).not.toHaveProperty('auditLogs');
    expect(PUBLIC_TOURNAMENT_PROJECTION).not.toHaveProperty('assignments');
  });
});
