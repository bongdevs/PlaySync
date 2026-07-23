# Local infrastructure

Milestone 1 uses the root `docker-compose.yml` for PostgreSQL, Valkey, and Mailpit.
Application containers and production deployment manifests are intentionally deferred.

The API/worker use provider-neutral configuration:

- PostgreSQL through `DATABASE_URL`
- Valkey through the Redis-compatible `VALKEY_URL`
- SMTP through `SMTP_*`
- local uploads through `LOCAL_STORAGE_ROOT`
- fake billing through `PAYMENT_PROVIDER=fake`

No paid or hosted provider is required.
