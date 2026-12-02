# Platform super admin and support operations

Milestone 18 is entirely local. The web admin runs at `http://localhost:3000/admin`, uses the
NestJS API at `http://localhost:4000`, persists operations in Docker PostgreSQL, logs SMTP
delivery through Mailpit, reads local upload usage, and uses the existing `FakePaymentProvider`.
It does not require a domain or any cloud account.

## Security policy

- Every `/admin/operations/*` endpoint requires an active user session and the separate
  `User.isPlatformAdmin` authorization bit. Organization roles never imply platform access.
- API responses select safe user fields and never return password hashes, reset tokens, session
  token hashes, two-factor secrets, or recovery-code hashes.
- Sensitive mutations require a password re-authentication no more than 10 minutes old and the
  explicit `X-Confirm-Action: CONFIRM` header.
- The `PlatformAdminSecurity` record is the optional two-factor foundation. When enabled,
  sensitive guards also require a recent two-factor verification timestamp. Secret material is
  ciphertext-only and is never included in admin responses.
- Manual payment reviews and refunds require `canReviewPayments` in addition to super-admin,
  re-authentication and confirmation. Ownership changes are not implemented; the separate
  `canChangeOwnership` permission is reserved for a later reviewed workflow.
- Support access never impersonates another user. A grant needs a 10+ character reason, lasts
  5–120 minutes, appears as a visible admin banner, expires automatically on read, and is fully
  audited. It grants no payment or ownership authority.
- Audit CSV is capped, permission-protected, and uses the same sensitive-action guard.

## Exact Windows setup

Run in PowerShell:

```powershell
Set-Location D:\React\playsync
Copy-Item .env.example .env -ErrorAction SilentlyContinue
docker compose up -d
docker compose ps
corepack enable
pnpm install
pnpm db:generate
pnpm db:migrate:deploy
pnpm db:seed
pnpm dev
```

After registering and verifying a local account, make only that account a platform admin. Replace
the email in both commands:

```powershell
docker compose exec postgres psql -U playsync -d playsync -c 'UPDATE "User" SET "isPlatformAdmin" = true WHERE email = ''admin@example.test'';'
docker compose exec postgres psql -U playsync -d playsync -c 'INSERT INTO "PlatformAdminSecurity" ("userId", "canReviewPayments", "createdAt", "updatedAt") SELECT id, true, NOW(), NOW() FROM "User" WHERE email = ''admin@example.test'' ON CONFLICT ("userId") DO UPDATE SET "canReviewPayments" = EXCLUDED."canReviewPayments", "updatedAt" = NOW();'
```

Sign out and back in, then open `http://localhost:3000/admin`.

## Manual test checklist

1. Sign in as a normal organization owner and open `/admin`. Confirm every admin API request is
   rejected with `403 PLATFORM_ADMIN_REQUIRED`; organization ownership must not grant access.
2. Sign in as the promoted platform admin. Confirm dashboard counts, users, organizations,
   tournaments, match status, plans/features, purchases, payments, refunds, coupons, jobs,
   emails, realtime connections, storage, errors, notes, flags and announcements load from the
   API. Empty datasets must show zero/empty records, not fabricated examples.
3. Search for a user, organization and tournament. Inspect the network response and confirm no
   password or credential fields are present. Create more than 25 records and confirm pagination
   metadata is returned.
4. Attempt a sensitive request without re-authenticating, then without
   `X-Confirm-Action: CONFIRM`; confirm both are rejected.
5. Enter the current admin password. Create a 30-minute support grant with a reason. Confirm the
   yellow banner names the organization and expiry, the grant is in PostgreSQL, and audit history
   contains `SUPPORT_ACCESS_GRANTED`.
6. Confirm support access does not change the signed-in user, organization ownership, package,
   purchase or payment data. Revoke it and confirm the banner disappears and the revocation is
   audited.
7. Temporarily set `canReviewPayments=false` in PostgreSQL and confirm payment review/refund is
   denied even after re-authentication. Restore it and verify a local fake refund creates an
   auditable `RefundRecord`.
8. Trigger registration or invitation email. Open `http://localhost:8025`, confirm delivery, then
   confirm `EmailDeliveryLog` contains only a SHA-256 recipient hash and masked domain hint.
9. Upload a tournament asset and confirm storage count/bytes change. Stop Mailpit or force a
   worker failure and confirm the failed email/job appears without exposing secrets.
10. Run the automated validation commands below.

```powershell
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm db:test:integration
```

## LAN testing

Use `HOST=0.0.0.0`, set the four validated public URLs to the trusted LAN IP, and include both
localhost and LAN origins in `ALLOWED_ORIGINS` and `SOCKET_ALLOWED_ORIGINS` as documented in the
root README. No business logic contains a localhost URL.
