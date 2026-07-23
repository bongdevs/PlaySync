# PlaySync Sports Rules

## 1. Scope

Cricket and football are initial independent modules. This document sets boundaries and initial rule coverage; detailed verified rule implementations belong to their scoring milestones. Milestone 1 contains descriptors only and no scoring logic.

## 2. Sport module contract

Every sport module must provide, without importing UI or infrastructure:

1. stable sport code and module/event schema versions;
2. settings schema and defaults;
3. match setup/participant validation;
4. command schema registry;
5. pure command validation against current state;
6. deterministic event emission;
7. deterministic reducer from prior state plus event;
8. lifecycle eligibility and result derivation;
9. public and overlay projection mapping;
10. statistics/standings hooks;
11. event upcasting policy and fixtures for conformance tests.

Core tournament code treats settings/events as versioned sport-owned data and never branches on cricket/football rules.

## 3. Common invariants

- Only server-validated commands produce events.
- Event order and match version are monotonic.
- Corrections append audit-safe events.
- A projection rebuild from the same event sequence produces the same result.
- Participants must belong to the match/tournament roster allowed by rule settings.
- Completing a match requires a sport-defined valid result or explicit abandonment/no-result path.
- Client-calculated score/totals are never accepted as authority.

## 4. Cricket MVP

Target coverage includes:

- configurable teams, playing XI, innings/overs, balls per over, powerplays where applicable;
- toss and decision;
- batter/bowler selection;
- legal delivery runs, boundaries, wicket types, extras, and non-delivery events;
- striker/non-striker changes and over completion;
- innings close by wickets, overs, declaration/forfeit where format allows, or target reached;
- target/chase state and result;
- corrections/undo through compensating events;
- deterministic scorecard, partnerships, bowling figures, and basic commentary.

Rules that require explicit configuration include limited-overs format, super over/tie handling, DLS or other rain method, retired hurt/out, free hit, no-ball/wide conventions, and competition-specific points/NRR.

DLS is deferred unless a verified rules/data implementation and licensing position are accepted. The system must not label a manual revised target as an automatically calculated DLS result.

## 5. Cricket event families

Planned families: match setup, toss, lineup confirmation, innings start/end, over start/end, delivery, wicket, penalty/adjustment, batter/bowler change, interruption/resumption, correction, result confirmation, abandonment.

A delivery payload records facts needed for deterministic reduction; it does not accept aggregate score totals.

## 6. Football MVP

Target coverage includes:

- regulation/half length, added time, optional extra time and shootout;
- lineup confirmation;
- start/end period, pause/resume authoritative clock segments;
- goal, own goal, penalty goal/miss, assist;
- yellow, second-yellow/red, direct red;
- substitutions;
- abandonment, correction, completion;
- result, points, goal difference, top scorers, and basic clean sheets.

The server stores clock anchor/segments, not an event each second. Clients derive the display clock from the latest authoritative state and server time.

## 7. Football event families

Planned families: lineup, period/clock segment, goal, disciplinary action, substitution, penalty/shootout attempt, interruption, correction, abandonment, result confirmation.

Second-yellow handling must create the correct dismissal state without double-counting a separate direct red in discipline totals.

## 8. Future sports

Hockey, basketball, and volleyball first pass the sport-module conformance suite. Core changes are allowed only when the new capability is genuinely universal; sport-specific clocks, periods, rotations, penalties, or scoring remain inside the module.

## 9. Rule governance

Each engine documents the rule source/version, product choices, competition overrides, known exclusions, and effective date. Rule changes create new event/settings schema versions with backward replay tests. Product copy must distinguish official-law behavior from organizer-configurable competition rules.

# Cricket engine (Milestone 8)

`packages/cricket-engine` implements limited-overs cricket as a pure event-sourced state machine.
Commands are validated against the current version and produce immutable, serializable,
sequence-numbered events. `rebuild(events, settings)` is the canonical projection path; no score
is stored as authoritative outside the event stream.

The engine supports configurable overs/balls, legal and illegal deliveries, wides, no-balls,
byes, leg byes, penalty runs, all requested wicket kinds, innings limits, strike rotation,
partnerships, fall of wickets, batter/bowler statistics, targets and run-rate projections.
`REVERSE_EVENT` and `CORRECT_EVENT` provide traceable correction commands; DLS and Test cricket
remain deferred.
