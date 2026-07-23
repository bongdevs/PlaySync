# PlaySync API Contract

## 1. Milestone 4 endpoints

Base URL: `http://localhost:4000`

| Method | Path           | Auth                      | Success                     | Purpose                         |
| ------ | -------------- | ------------------------- | --------------------------- | ------------------------------- |
| `GET`  | `/health/live` | None                      | `200`                       | Process liveness                |
| `GET`  | `/health`      | None                      | `200` ready, `503` degraded | PostgreSQL and Valkey readiness |
| `GET`  | `/docs`        | None in local development | `200`                       | Swagger UI                      |

### Authentication

| Method   | Path                           | Auth         | Purpose                         |
| -------- | ------------------------------ | ------------ | ------------------------------- |
| `GET`    | `/auth/csrf`                   | None         | Issue double-submit CSRF token  |
| `POST`   | `/auth/register`               | None+CSRF    | Register and email verification |
| `POST`   | `/auth/verify-email`           | None+CSRF    | Consume verification token      |
| `POST`   | `/auth/login`                  | None+CSRF    | Create cookie session           |
| `POST`   | `/auth/refresh`                | Refresh+CSRF | Rotate refresh session          |
| `POST`   | `/auth/forgot-password`        | None+CSRF    | Send non-enumerating reset flow |
| `POST`   | `/auth/reset-password`         | None+CSRF    | Reset password and sessions     |
| `POST`   | `/auth/logout`                 | Access+CSRF  | Revoke current session          |
| `GET`    | `/auth/me`                     | Access       | Current user and memberships    |
| `GET`    | `/auth/sessions`               | Access       | List devices/sessions           |
| `DELETE` | `/auth/sessions/:sessionId`    | Access+CSRF  | Revoke owned session            |
| `POST`   | `/auth/sessions/revoke-others` | Access+CSRF  | Revoke all except current       |

### Organizations

| Method   | Path                                                    | Permission            |
| -------- | ------------------------------------------------------- | --------------------- |
| `POST`   | `/organizations`                                        | Authenticated user    |
| `PATCH`  | `/organizations/:organizationId`                        | `organization.update` |
| `POST`   | `/organizations/switch`                                 | Active membership     |
| `GET`    | `/organizations/:organizationId/members`                | `members.read`        |
| `POST`   | `/organizations/:organizationId/invitations`            | `members.manage`      |
| `DELETE` | `/organizations/:organizationId/members/:memberId`      | `members.manage`      |
| `PATCH`  | `/organizations/:organizationId/members/:memberId/role` | `members.manage`      |
| `POST`   | `/invitations/accept`                                   | Invited user+CSRF     |
| `POST`   | `/invitations/reject`                                   | Invited user+CSRF     |

Every organization route scopes membership and resource lookup by `organizationId`. Active
organization is a convenience HTTP-only cookie and never grants access by itself.

### Liveness response

```json
{
  "service": "playsync-api",
  "status": "ok",
  "timestamp": "2026-07-23T12:00:00.000Z"
}
```

### Readiness response

```json
{
  "service": "playsync-api",
  "status": "ok",
  "timestamp": "2026-07-23T12:00:00.000Z",
  "dependencies": {
    "database": { "status": "up", "latencyMs": 3 },
    "valkey": { "status": "up", "latencyMs": 1 }
  }
}
```

When degraded, `status` is `degraded`, the HTTP status is `503`, and a dependency may include a diagnostic `message`. Production hardening must replace raw driver text with a safe code/message before public exposure.

## 2. REST conventions

- JSON over HTTPS in production; JSON over HTTP on localhost/LAN.
- Milestone 4 routes are unversioned while the contract is internal/local; add `/v1` before an
  external compatibility commitment.
- Resource IDs are opaque public-safe strings.
- Incoming payloads are Zod/class-validator validated at the boundary and domain validated afterward.
- Timestamps are RFC 3339 UTC strings.
- Pagination uses stable cursor-based pagination for changing/large collections.
- Filtering/sorting fields are explicit allowlists.
- Mutations return the authoritative resource/projection version.

## 3. Error envelope

Target business routes use:

```json
{
  "error": {
    "code": "MATCH_VERSION_CONFLICT",
    "message": "The match changed. Refresh before retrying.",
    "requestId": "opaque-correlation-id",
    "details": {}
  }
}
```

`details` is optional, structured, safe for the caller, and never includes stack traces, SQL, secrets, or another tenant's existence. Validation errors identify allowed fields/paths. Stable codes, not English messages, drive translated UI behavior.

## 4. Authentication and authorization

Every protected request:

1. authenticates the session;
2. verifies CSRF for cookie-authenticated unsafe methods;
3. resolves organization membership;
4. checks permission and assignment scope;
5. queries the resource constrained by organization;
6. records high-risk audit context.

Returning `404` instead of `403` for cross-tenant resource enumeration is preferred where it avoids confirming existence.

## 5. Idempotency and concurrency

Scoring, payment callbacks, imports, and other retryable critical mutations require an idempotency key. Reuse with identical intent returns the prior result; reuse with a conflicting payload returns a conflict.

Match mutations include `expectedVersion`. A stale version returns `409 MATCH_VERSION_CONFLICT`. Package final-credit consumption and event append are transactional.

## 6. Target route groups

These route families are design reservations, not Milestone 1 implementations:

- `/v1/auth/*`
- `/v1/organizations/*`
- `/v1/tournaments/*`
- `/v1/matches/*`
- `/v1/scoring/*`
- `/v1/public/*`
- `/v1/overlays/*`
- `/v1/entitlements/*`
- `/v1/orders/*`
- `/v1/admin/*`

Routes are introduced only with their milestone and tests.

## 7. Socket.IO target contract

Handshake auth differs by audience: user session for organizer/scorer, public scope for public data, overlay token for OBS. The server chooses authorized rooms.

Messages carry:

- event/message ID;
- aggregate ID;
- projection version/sequence;
- schema version;
- event name;
- safe payload;
- server timestamp.

Clients detect version gaps and fetch a current REST snapshot. A Socket.IO message is never the durable acknowledgement of a scoring command.

## 8. CORS and LAN

HTTP CORS uses `ALLOWED_ORIGINS`; Socket.IO uses `SOCKET_ALLOWED_ORIGINS`. Exact origins include scheme and port. Wildcard origins with credentials are prohibited. Local/LAN values are configuration, not source changes.

## 9. Milestone 5 tournament endpoints

Protected routes are scoped beneath `/organizations/:organizationId/tournaments` and require a
membership plus the named permission.

| Method and path                                   | Permission            | Purpose                                      |
| ------------------------------------------------- | --------------------- | -------------------------------------------- |
| `GET /`                                           | `tournaments.read`    | List active tenant tournaments               |
| `GET /options/venues`                             | `tournaments.read`    | List tenant-safe default-venue options       |
| `GET /:tournamentId`                              | `tournaments.read`    | Read a tenant tournament and assignments     |
| `POST /`                                          | `tournaments.manage`  | Create a draft                               |
| `PATCH /:tournamentId`                            | `tournaments.manage`  | Edit permitted fields                        |
| `POST /:tournamentId/duplicate`                   | `tournaments.manage`  | Duplicate a draft                            |
| `POST /:tournamentId/publish`                     | `tournaments.publish` | Publish into registration or scheduled state |
| `POST /:tournamentId/status`                      | `tournaments.publish` | Apply an allowed lifecycle transition        |
| `POST /:tournamentId/archive`                     | `tournaments.publish` | Archive the tournament                       |
| `POST /:tournamentId/assignments`                 | `tournaments.assign`  | Add a tenant member assignment               |
| `DELETE /:tournamentId/assignments/:assignmentId` | `tournaments.assign`  | Soft-remove an assignment                    |
| `POST /:tournamentId/uploads/:kind`               | `tournaments.manage`  | Upload `logo`, `cover`, or `rules`           |

Public routes are `GET /sports`, `GET /public/tournaments/slug-availability?slug=...`,
`GET /public/tournaments/:slug`, and `GET /public/uploads/:assetId`. Public tournament responses
are built from an explicit allowlist and never serialize an internal tournament row. Private,
draft, suspended, and archived tournaments do not resolve publicly.

## 10. Milestone 6 participant endpoints

Participant routes are beneath `/organizations/:organizationId` and require
`participants.read` or `participants.manage`. List responses use
`{ items, page, pageSize, total, pageCount }`; `search` is case-insensitive and bounded.

| Method and path                                              | Purpose                                  |
| ------------------------------------------------------------ | ---------------------------------------- |
| `GET/POST /teams`, `GET/PATCH/DELETE /teams/:teamId`         | Tenant teams and manager/branding fields |
| `GET/POST /players`, `PATCH/DELETE /players/:playerId`       | Reusable player profiles and privacy     |
| `GET/POST /venues`, `PATCH /venues/:venueId`                 | Venues and pitch/field names             |
| `GET/POST /officials`, `PATCH/DELETE /officials/:officialId` | Officials by role                        |
| `GET/POST /tournaments/:tournamentId/roster`                 | Tournament-specific roster upsert/list   |
| `DELETE /tournaments/:tournamentId/roster/:rosterId`         | Release a roster player before lock      |
| `GET /tournaments/:tournamentId/registrations`               | Team registration approvals              |
| `POST /tournaments/:tournamentId/registrations/:teamId`      | Submit a team                            |
| `PATCH /registrations/:registrationId`                       | Approve, reject, or withdraw             |
| `POST /teams/import/preview`, `POST /teams/import`           | Validated team CSV preview/import        |
| `POST /players/import/preview`, `POST /players/import`       | Validated player CSV preview/import      |
| `GET /teams/export`, `GET /players/export`                   | CSV exports                              |

CSV requests use `{ "csv": "..." }`; preview returns valid-row counts and row/field errors.
Roster writes enforce `rosterLockAt`, configured jersey uniqueness, and organization ownership.

## 11. Milestone 7 fixture endpoints

Protected fixture routes are tenant-scoped beneath
`/organizations/:organizationId/tournaments/:tournamentId/matches`.

| Method and path                          | Purpose                                                                      |
| ---------------------------------------- | ---------------------------------------------------------------------------- |
| `GET /matches`                           | Paginated fixture list with participants, venue, officials, and dependencies |
| `POST /matches`                          | Create a manually edited match                                               |
| `POST /matches/generate`                 | Generate supported fixture formats                                           |
| `PATCH /matches/:matchId`                | Reschedule, assign venue, transition, cancel, postpone, or mark walkover     |
| `POST /matches/:matchId/officials`       | Assign an official or scorer                                                 |
| `GET /public/tournaments/:slug/fixtures` | Public allowlisted fixture projection                                        |

Generation preserves manually edited matches. Existing fixtures require
`confirmRegeneration: true`; generated matches are soft-deleted and dependencies rebuilt.

## 12. Milestone 9 scorer events

`GET` and `POST /organizations/:organizationId/tournaments/:tournamentId/matches/:matchId/events`
load and append tenant-scoped scoring events. Requests include UUID `commandId`,
`expectedVersion`, `eventType`, and JSON `payload`; the API enforces append order, idempotency,
tenant ownership, and optimistic version checks.

## 13. Milestone 10 realtime and live projections

- `GET /organizations/:organizationId/tournaments/:tournamentId/matches/:matchId/events/snapshot`
  returns a rebuilt protected snapshot.
- `GET /public/tournaments/:slug/matches/:matchId/snapshot` returns an allowlisted public snapshot.
- Socket.IO namespace `/matches` supports `match.subscribe`, `match.snapshot`, and `match.update`.
  Public subscriptions require no credentials; protected clients must use the authenticated
  origin/session. REST remains the recovery source of truth.
