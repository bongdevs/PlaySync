# PlaySync Design System

## 1. Scope

Milestone 2 establishes the visual language, accessible component contracts, and application
shells. It does not add authentication, tournament, scoring, billing, storage, email, or realtime
business behavior. Representative content exists only to make layout and component states
reviewable.

The component laboratory is available at `http://localhost:3000/design-system`.

## 2. Brand direction: Universal Court

The supplied `playsync-brand-color-comparison.html` is the source for the selected palette.

| Role                    | Token               | Value     | Use                                                        |
| ----------------------- | ------------------- | --------- | ---------------------------------------------------------- |
| Brand                   | `--ps-brand`        | `#0EA5A5` | Identity, decorative emphasis, large UI                    |
| Accessible brand action | `--ps-brand-action` | `#0A8484` | Normal-size controls with white text                       |
| Secondary               | `--ps-secondary`    | `#6D5DFB` | Secondary actions, focus relationship, cricket boundaries  |
| Accent                  | `--ps-accent`       | `#FF6F61` | Highlights and high-energy sport moments                   |
| Live                    | `--ps-live`         | `#E01640` | Live state only                                            |
| Success                 | `--ps-success`      | `#22B07D` | Completed/healthy state                                    |
| Warning                 | `--ps-warning`      | `#F2A93C` | Attention/pending state                                    |
| Danger                  | `--ps-danger`       | `#E5484D` | Errors, wickets, destructive actions                       |
| Light background        | `--ps-bg`           | `#F6FBFB` | Page canvas                                                |
| Light surface           | `--ps-surface`      | `#FFFFFF` | Raised content                                             |
| Dark background         | dark `--ps-bg`      | `#0B1414` | Dark canvas and broadcast surfaces                         |
| Dark surface            | dark `--ps-surface` | `#101C1C` | Dark raised content                                        |
| Primary text            | `--ps-text`         | `#0B1A1A` | Body and headings                                          |
| Secondary text          | `--ps-text-muted`   | `#5A6B6B` | Supporting copy; not for low-contrast decorative placement |
| Border                  | `--ps-border`       | `#D5E6E6` | Control and structural separation                          |

Do not use vivid brand teal for normal-size white button text. Use the darker action token. Do not
use status colors as decoration when they could be mistaken for product state.

## 3. Token rules

- Components consume semantic tokens, not raw palette values.
- Spacing follows the shared 4px-based scale (`--ps-space-1` through `--ps-space-16`).
- Radius levels are small, medium, large, extra-large, and full. Controls default to medium;
  surfaces default to large.
- Shadows communicate elevation only. Borders remain present where surface boundaries must work
  without shadows.
- Motion is brief and nonessential. `prefers-reduced-motion` disables meaningful animation.
- Dark mode is selected with `data-theme="dark"` at a containing boundary. The light theme is the
  initial launch default.

## 4. Typography

The system font stack is:

`Inter, Noto Sans Bengali, Hind Siliguri, system UI`

This provides Latin and Bangla fallbacks without requiring a network font. Text containers must
allow the taller Bangla glyph metrics and must not use fixed text heights. Language-specific
content should set `lang="bn"` or `lang="en"` at the closest practical boundary.

## 5. Accessibility contract

- Every interactive control has a visible focus indicator with at least a 3px outline.
- Inputs expose programmatic labels. Hint/error text is connected by `aria-describedby`; error
  state uses `aria-invalid`.
- Modal, drawer, and alert surfaces use the native `dialog` element, which supplies top-layer
  focus containment and Escape behavior in supported browsers.
- Tabs expose `tablist`, `tab`, and `tabpanel` semantics and support left/right arrow selection.
- Tables include a caption and remain keyboard-scrollable on narrow viewports.
- Toasts use a polite live region; critical errors use `role="alert"`.
- Navigation exposes named landmarks and `aria-current`.
- Scorer action targets are at least 64px high; persistent scorer navigation accounts for mobile
  safe areas.
- Color is never the only state signal: status components always include text.

## 6. Component inventory

`packages/ui` exports:

- Actions: Button, ConfirmAction
- Forms: Input, SearchInput, Select, Checkbox, Radio, Switch, Textarea, DateTimeControls, FileUpload
- Layers/feedback: Modal, Drawer, AlertDialog, ToastProvider/useToast, Badge, EmptyState, Skeleton,
  ErrorState
- Data/navigation: Tabs, Table, Pagination, Dropdown, Avatar, Breadcrumb, StatCard
- Structure: Card, Header, DashboardSidebar, MobileBottomNavigation
- Shells: PublicMarketingShell, AuthenticationShell, OrganizerDashboardShell, ScorerShell,
  PublicTournamentShell, ObsOverlayShell, SuperAdminShell

## 7. Shell routes

| Shell                | Local route                              |
| -------------------- | ---------------------------------------- |
| Public marketing     | `http://localhost:3000/`                 |
| Authentication       | `http://localhost:3000/auth`             |
| Organizer dashboard  | `http://localhost:3000/dashboard`        |
| Scorer PWA shell     | `http://localhost:3001/`                 |
| Public tournament    | `http://localhost:3000/tournaments/demo` |
| OBS overlay          | `http://localhost:3002/`                 |
| Super-admin          | `http://localhost:3000/admin`            |
| Component laboratory | `http://localhost:3000/design-system`    |

The component laboratory is the Storybook-equivalent preview for this milestone. It uses the
actual workspace package in the actual Next.js rendering environment, avoids a second build
pipeline, and provides loading, empty, error, disabled, light, and dark examples.

The scorer publishes a local web app manifest and standalone display metadata. Offline caching,
IndexedDB command persistence, and service-worker synchronization remain deferred to their named
milestone.

## 8. OBS rules

The overlay document and shell backgrounds must remain transparent. The shell is a fixed,
overflow-hidden, pointer-events-disabled canvas with no header, footer, navigation, or page
padding. Individual overlay routes own only their graphic and safe positioning. OBS Browser Source
is the manual acceptance surface.

## 9. Change governance

New app-specific controls should first be evaluated for addition to `packages/ui`. A component
change must preserve keyboard behavior, both themes, Bangla/English layout, narrow viewports, and
disabled/loading/error states. Raw localhost URLs and business behavior do not belong in UI
components.
