# PlaySync API Contract

## 1. Milestone 1 endpoints

Base URL: `http://localhost:4000`

| Method | Path           | Auth                      | Success                     | Purpose                         |
| ------ | -------------- | ------------------------- | --------------------------- | ------------------------------- |
| `GET`  | `/health/live` | None                      | `200`                       | Process liveness                |
| `GET`  | `/health`      | None                      | `200` ready, `503` degraded | PostgreSQL and Valkey readiness |
| `GET`  | `/docs`        | None in local development | `200`                       | Swagger UI                      |

No authentication or business endpoint exists in Milestone 1.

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

## 2. Future REST conventions

- JSON over HTTPS in production; JSON over HTTP on localhost/LAN.
- Version prefix `/v1` begins when business routes are introduced.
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

## 4. Authentication and authorization target

Cookie/session details are finalized in the authentication milestone. Every protected request:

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
