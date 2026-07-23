# PlaySync Progress

## Current milestone

**Milestone 2 — Design System and Application Shells**

Status: **Implemented and automated checks complete; manual browser/OBS review remains environment-dependent.**

Last updated: 2026-07-23

## Completed

- Adopted the supplied Universal Court palette as semantic light/dark design tokens.
- Added shared spacing, typography, radius, shadow, focus, motion, and status tokens.
- Added the complete requested component inventory in `packages/ui`.
- Added visible focus, labeled/error-connected forms, native dialog semantics, keyboard tabs,
  responsive tables, live regions, and reduced-motion support.
- Added Bangla/English-compatible local font stacks and bilingual visual examples.
- Added the public marketing, authentication, organizer dashboard, scorer, public tournament, OBS
  overlay, and super-admin shells.
- Added a responsive off-canvas dashboard sidebar and safe-area-aware mobile bottom navigation.
- Added touch-first scorer controls with minimum 64px action height.
- Added scorer PWA manifest/standalone metadata; offline caching and synchronization remain deferred.
- Kept the OBS document and shell fully transparent with no application chrome.
- Added `/design-system` as an in-application component laboratory with light, dark, loading, empty,
  error, disabled, layer, form, navigation, and data examples.
- Added five shared UI contract tests.
- Added `docs/DESIGN_SYSTEM.md` and ADRs 014–016.

## Route inventory

| Surface              | Route                   |
| -------------------- | ----------------------- |
| Marketing            | web `/`                 |
| Authentication       | web `/auth`             |
| Organizer dashboard  | web `/dashboard`        |
| Public tournament    | web `/tournaments/demo` |
| Super-admin          | web `/admin`            |
| Component laboratory | web `/design-system`    |
| Scorer               | scorer `/`              |
| OBS overlay          | overlay `/`             |
| Health pages         | each frontend `/health` |

## Scope boundary

The routes use representative content solely to validate the components and shells. No
authentication, tournament, match, scoring, payment, storage, email, realtime, or other business
API was implemented. Existing local provider and environment contracts remain unchanged.

## Manual completion gate

1. Run the exact commands in `README.md`.
2. Review `/design-system` at phone, tablet, and desktop widths in both theme previews.
3. Keyboard through every control; verify focus visibility, modal/drawer Escape close, tab arrow
   navigation, and no focus loss.
4. Review `/auth`, `/dashboard`, `/tournaments/demo`, and `/admin` at narrow and wide widths.
5. Review scorer controls on a touch device or responsive emulation; confirm targets do not overlap.
6. Load `http://localhost:3002` in OBS Browser Source and confirm everything outside the scorebar is
   transparent.
7. Review the bilingual examples on Windows and a mobile device.
8. Repeat using the configured LAN IP from a trusted second device.

## Not implemented

- Authentication, sessions, organizations, RBAC, or tenant data.
- Tournament/team/player/match features.
- Scoring engines, persisted scorer actions, PWA install/offline behavior, or synchronization.
- Realtime transport, overlay tokens, or live API data.
- Business file upload, email, billing, or payments.
- Automated screenshot baselines and full browser E2E suites.

## Next milestone

Milestone 3 should begin only after the manual Milestone 2 completion gate is accepted.
