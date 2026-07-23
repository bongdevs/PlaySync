# PlaySync Billing and Entitlement Rules

## 1. Milestone status

Milestone 1 validates `PAYMENT_PROVIDER=fake` and creates a billing package boundary only. There is no checkout, order, price, entitlement, usage, or payment code. No real gateway or paid service is required.

## 2. Product model

- A package/entitlement is assigned to exactly one tournament.
- Free tournaments may start at most two distinct matches.
- Paid plans set match limits, validity, and feature entitlements.
- Draft/scheduled matches consume nothing.
- First transition of a match to `LIVE` consumes one match usage atomically.
- Restarting/resuming the same match consumes no additional usage.
- Deleting/cancelling a previously started match does not automatically refund usage.
- Expiry/exhaustion blocks new entitled actions but does not delete or hide historical data.
- A match already `LIVE` when validity expires may finish.
- Transfers, refunds, manual credits, upgrades, and extensions are explicit audited operations.

## 3. Provisional plan catalog

Names/limits are planning defaults and must be confirmed before Milestone 14 seed data:

| Plan            |         Match limit |          Validity | Notes                                     |
| --------------- | ------------------: | ----------------: | ----------------------------------------- |
| Free            |                   2 |  15 days proposed | Basic overlay, platform branding          |
| Starter         |                  10 |  60 days proposed | Paid feature set to be finalized          |
| Tournament      |                  16 |  90 days proposed | Paid feature set to be finalized          |
| League          |                  30 | 120 days proposed | Paid feature set to be finalized          |
| Unlimited Event | Unlimited in period |  90 days proposed | Still constrained by concurrency/fair use |

Prices, taxes, currency, activation moment, grace periods, refund policy, and exact feature matrix are open product decisions. The system must not embed these provisional values outside editable plan data.

## 4. Validity

Preferred activation proposal: validity begins when a verified entitlement is activated, with the activation trigger explicitly stored. Alternatives are purchase time or first match start. This must be decided before implementation.

All comparisons use authoritative server time. Store period start/end as UTC instants and show them in tournament timezone. Jobs can mark/report expiry, but authorization computes effective entitlement from durable dates and revocation state even if a job is delayed.

## 5. Entitlement keys

Initial candidates:

- `max_matches`
- `max_teams`
- `max_members`
- `max_active_scorers`
- `max_concurrent_live_matches`
- `basic_overlay`
- `premium_overlay`
- `custom_branding`
- `remove_platform_branding`
- `sponsor_rotation`
- `csv_export`
- `custom_domain`
- `api_access`

The API enforces keys. UI visibility is convenience, not security.

## 6. Usage concurrency

Starting a match:

1. authorize and validate match readiness;
2. lock/read the current tournament entitlement;
3. check current time, revocation, feature, concurrency, and remaining match count;
4. insert the unique match usage entry;
5. transition the match and append events/outbox in the same transaction;
6. commit or reject without partial consumption.

Two concurrent attempts at the final credit must yield one success at most.

## 7. Provider architecture

Domain services depend on `PaymentProvider`, not a gateway SDK. Required future capabilities include create checkout, verify/query transaction, normalize status, validate callback/webhook, and refund where supported.

`FakePaymentProvider` is the only allowed local provider until the payment milestone. It must be deterministic, explicitly labeled fake, and unable to contact a real gateway. It may simulate success/failure/duplicate callbacks for tests.

Prices and package IDs are resolved server-side. A frontend total is never trusted.

## 8. Audit and retention

Entitlement grant, usage, refund/credit, expiry, revocation, upgrade, and extension record actor, reason/source, prior/new values, tournament, correlation, and time. Financial/legal records follow a separately approved retention policy and are not erased merely because the tournament or account is hidden.
