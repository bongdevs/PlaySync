# PlaySync Product Requirements

## 1. Product statement

PlaySync lets an organizer create a sport-specific tournament, manage participants and fixtures, score matches, publish live information, and supply OBS-ready graphics from one tenant-isolated system. The initial audience is local and regional cricket and football organizers, scorers, stream operators, teams, and viewers, with first-class Bangla and English support.

## 2. Product goals

- Make a one-match event and a multi-match tournament equally natural.
- Keep live scoring fast, recoverable, auditable, and usable on mobile.
- Deliver public and broadcast updates from the same accepted source events.
- Prevent one organization from seeing or changing another's protected data.
- Enforce tournament packages without deleting historical sporting data.
- Add sports through modules instead of conditions scattered across the platform.
- Remain fully testable locally and portable to production providers later.

## 3. Actors and roles

Platform roles are separate from organization roles.

| Role                 | Scope                        | Intended capability                                                                                                   |
| -------------------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Platform super-admin | Platform                     | Support and platform configuration through separately protected routes; not an implicit organization member.          |
| Owner                | Organization                 | Full organization control, billing authority, member administration; at least one owner must remain.                  |
| Admin                | Organization                 | Manage organization operations and most tournament resources, except ownership-only actions.                          |
| Tournament manager   | Assigned tournaments         | Configure tournaments, teams, fixtures, assignments, and publishing within assignment.                                |
| Scorer               | Assigned matches/tournaments | Acquire scorer access and submit valid scoring commands; cannot administer billing or membership.                     |
| Stream operator      | Assigned tournaments/matches | Create/rotate overlay access and manage broadcast presentation; cannot score unless separately granted.               |
| Team manager         | Assigned team/tournament     | Maintain permitted team profile, roster, and registration data before lock deadlines.                                 |
| Viewer               | Organization                 | Read protected organization information explicitly shared with members; no mutation rights.                           |
| Public visitor       | Public                       | Read approved published fields and connect to public live streams; never receives private contacts or internal notes. |

Roles resolve to permissions. Assignment scope narrows permissions; it never expands them.

## 4. Permission matrix

`✓` means allowed by default within scope, `A` means only when explicitly assigned, and `—` means denied. Owners may delegate within policy but cannot bypass platform security boundaries.

| Capability                   | Owner | Admin | Tournament manager | Scorer | Stream operator | Team manager | Viewer |
| ---------------------------- | :---: | :---: | :----------------: | :----: | :-------------: | :----------: | :----: |
| Manage organization/profile  |   ✓   |   ✓   |         —          |   —    |        —        |      —       |   —    |
| Manage members/roles         |   ✓   |   ✓   |         —          |   —    |        —        |      —       |   —    |
| Transfer/finalize ownership  |   ✓   |   —   |         —          |   —    |        —        |      —       |   —    |
| Manage package/purchase      |   ✓   |   A   |         —          |   —    |        —        |      —       |   —    |
| Create/manage tournament     |   ✓   |   ✓   |         A          |   —    |        —        |      —       |   —    |
| Manage teams/rosters         |   ✓   |   ✓   |         A          |   —    |        —        |      A       |   —    |
| Manage fixtures/officials    |   ✓   |   ✓   |         A          |   —    |        —        |      —       |   —    |
| Start/score assigned match   |   ✓   |   ✓   |         A          |   A    |        —        |      —       |   —    |
| Correct/finalize score       |   ✓   |   ✓   |         A          |   A    |        —        |      —       |   —    |
| Manage overlay tokens/layout |   ✓   |   ✓   |         A          |   —    |        A        |      —       |   —    |
| Read organization data       |   ✓   |   ✓   |         A          |   A    |        A        |      A       |   ✓    |
| View audit/billing history   |   ✓   |   A   |         —          |   —    |        —        |      —       |   —    |

High-risk actions may require a narrower permission than the role default, confirmation, or recent authentication. Public visibility never grants mutation rights.

## 5. Functional requirements

### Identity and tenancy

- A person registers once and may belong to multiple organizations.
- A member explicitly selects an active organization; the API still authorizes every resource independently.
- Owners can create organizations, invite members, assign allowed roles, and remove/revoke access.
- Organization deletion follows retention and recovery policy, not immediate cascading loss.

### Tournament management

- Every tournament belongs to exactly one organization and one sport.
- One tournament may have one, two, or many matches.
- Organizers manage identity, locale, timezone, dates, visibility, rules, contact fields, branding, venues, teams, rosters, officials, formats, fixtures, and assignments.
- Sport cannot change after the first match starts.
- Published endpoints expose a curated projection, not database records.

### Scoring and results

- Scorers submit commands; the server validates them against current sport state and permissions.
- Accepted commands create ordered match events and updated projections atomically.
- Cricket records deliveries and non-delivery events ball by ball.
- Football records timeline events and authoritative clock segments, not one event per second.
- Corrections preserve history and identify the actor/reason.
- Repeated commands with the same idempotency key cannot create duplicate sporting events.

### Public/realtime

- Public tournament, fixture, match, standings, and statistics views update from approved projections.
- Reconnect first establishes a current version/snapshot, then receives later events.
- Public consumers never receive private roster contacts, internal notes, billing, or operational metadata.

### OBS

- A stream operator creates a scoped, revocable, read-only overlay URL.
- An overlay requests only a minimal broadcast projection and subscribes to scoped updates.
- Transparent rendering, reconnect, reduced animation, and token rotation are supported.
- Overlay URLs are secrets; the browser source does not gain organizer permissions.

### Billing and entitlements

- Free access permits no more than two distinct started matches per tournament.
- Paid packages attach to one tournament and define match/feature limits plus validity.
- Usage is consumed atomically on first start, not draft/schedule creation.
- Expiry blocks new entitled actions but keeps data readable and allows an already-live match to finish.
- Local billing uses `FakePaymentProvider`; no real charge or payment account is required.

### Localization and accessibility

- User-visible product copy is translatable into English and Bangla.
- Persist locale-neutral domain data; store user-authored multilingual fields only where the feature supports variants.
- Dates/times are stored as instants plus tournament timezone and displayed in the selected locale.
- Core flows must be keyboard operable, screen-reader meaningful, color-independent, and touch-friendly.

## 6. Lifecycles

### Tournament

| State          | Meaning                                        | Allowed next states                                                             |
| -------------- | ---------------------------------------------- | ------------------------------------------------------------------------------- |
| `DRAFT`        | Private setup                                  | `REGISTRATION`, `SCHEDULED`, `SUSPENDED`, `ARCHIVED`                            |
| `REGISTRATION` | Team/player intake open                        | `SCHEDULED`, `SUSPENDED`, `ARCHIVED`                                            |
| `SCHEDULED`    | Published schedule ready                       | `ACTIVE`, `REGISTRATION`, `SUSPENDED`, `ARCHIVED`                               |
| `ACTIVE`       | At least one match in progress or event active | `COMPLETED`, `SUSPENDED`                                                        |
| `COMPLETED`    | Results finalized                              | `ARCHIVED`; exceptional audited reopen by privileged policy                     |
| `SUSPENDED`    | Platform/organization hold                     | Resume previous valid state or `ARCHIVED`; public behavior is policy-controlled |
| `ARCHIVED`     | Read-mostly historical record                  | Audited restore to an allowed non-active state                                  |

Transition preconditions include permissions, valid dates/settings, entitlement checks, and consistency with child matches. Status changes are audited.

### Match

| State       | Meaning                           | Allowed next states                        |
| ----------- | --------------------------------- | ------------------------------------------ |
| `DRAFT`     | Participants/settings incomplete  | `SCHEDULED`, `CANCELLED`                   |
| `SCHEDULED` | Ready and timed                   | `READY`, `POSTPONED`, `CANCELLED`          |
| `READY`     | Lineups/assignments validated     | `LIVE`, `POSTPONED`, `CANCELLED`           |
| `LIVE`      | Scoring active                    | `PAUSED`, `COMPLETED`, `ABANDONED`         |
| `PAUSED`    | Temporarily stopped               | `LIVE`, `ABANDONED`                        |
| `COMPLETED` | Result finalized                  | Audited correction/reopen policy only      |
| `POSTPONED` | Must be rescheduled               | `SCHEDULED`, `CANCELLED`                   |
| `ABANDONED` | Ended without ordinary completion | Result/no-result processing, then retained |
| `CANCELLED` | Will not be played                | Terminal, retained for audit               |

The first transition to `LIVE` consumes a match credit once. Re-entry to `LIVE` after pause/restart does not.

### Package/entitlement

| State       | Meaning                       | Transition                                           |
| ----------- | ----------------------------- | ---------------------------------------------------- |
| `PENDING`   | Assignment/order not verified | `ACTIVE`, `CANCELLED`, `EXPIRED`                     |
| `ACTIVE`    | Within validity and usable    | `EXHAUSTED`, `EXPIRED`, `REVOKED`, upgraded/extended |
| `EXHAUSTED` | Match limit used              | Upgrade/extension may restore capability             |
| `EXPIRED`   | Validity ended                | Extension/upgrade creates an auditable new period    |
| `REVOKED`   | Administrative reversal       | Explicit privileged restore only                     |
| `CANCELLED` | Never activated               | Terminal                                             |

Package state is derived from verified grant, period, usage ledger, and revocation—not trusted from the client.

## 7. Offline synchronization requirements

- The scorer caches only an authorized match package and minimum identity/roster data.
- Every command has a client UUID, expected match version, local sequence, timestamp, and schema version.
- One primary scorer lease controls writable offline access.
- Pending commands remain in IndexedDB until server acknowledgement.
- Reconnect submits in order. Duplicate acknowledgement is safe.
- A version mismatch stops automatic replay and shows a conflict workflow; local commands are never silently discarded.
- A support recovery export is available; logout warns about or safely handles pending work.
- Initial offline delivery is cricket-first. Football reuses the command transport after its conflict rules are proven.

## 8. Data retention product behavior

- Expiry, suspension, membership removal, and package exhaustion do not delete tournament or match history.
- Soft deletion hides recoverable records while preserving referential/audit integrity.
- Legal/security deletion requests anonymize or delete eligible personal data while retaining minimally necessary sporting, financial, anti-abuse, and audit records.
- Retention periods are configurable and documented before production launch; local development uses non-production test data.
- Organization export and deletion are asynchronous, audited operations with authorization and a recovery window.

## 9. Nonfunctional requirements

- Correctness: deterministic projections and transactional critical writes.
- Consistency: each match has an increasing version and event sequence.
- Availability: clients recover from reconnect using durable state.
- Performance targets are defined and measured in `TEST_PLAN.md`, not assumed.
- Security: least privilege, tenant scoping, safe cookies/tokens, input/file validation, rate limits, and secret redaction.
- Observability: correlation IDs and structured events without sensitive payload leakage.
- Portability: PostgreSQL, Valkey-compatible protocols, SMTP, local/S3-compatible storage interfaces, and payment provider adapters.

## 10. Acceptance

Requirements are accepted only when demonstrable through real local API/UI flows, automated tests at the appropriate level, and manual browser/device/OBS checks. Placeholder controls, mocked production paths presented as complete, and client-only enforcement are not accepted.
