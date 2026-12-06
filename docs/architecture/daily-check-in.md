# Design: Daily family check-in app

**Date:** 2026-12-06
**Status:** proposed
**PRD:** [docs/product/daily-check-in.md](../product/daily-check-in.md) (accepted, PR #1)
**Stack:** Expo SDK 58 (React Native, TypeScript strict) + Supabase (Postgres 15+, Auth, Row Level Security, Edge Functions on Deno/TypeScript, pg_cron, pg_net) + Expo push service. Local dev in Docker via the Supabase CLI. CI on GitHub Actions.

## Problem

Adult children need to know daily that a parent living elsewhere is okay, and be alerted reliably and only when something is missed (PRD stories 1 to 7). The system has two hard requirements: a missed check-in must be detected even when the parent's phone is off, dead or offline, and medicine and mood data are health data that must never leak. It must run at $0 hosting cost for the first families, on Android and iOS, in English, Hindi, Spanish and Telugu.

## Design

```mermaid
flowchart LR
  subgraph Phones
    P["Parent app<br/>Expo, offline queue,<br/>local reminder notifications"]
    F["Family app<br/>Expo, same binary,<br/>family role"]
  end
  subgraph Supabase
    A["Auth<br/>email code, Google, Apple,<br/>anonymous for parent device"]
    DB[("Postgres<br/>tables + RLS + RPC functions")]
    CRON["pg_cron<br/>every minute"]
    ENG["escalation_tick()<br/>SQL state machine"]
    OUT[("notification_outbox")]
    DISP["Edge Function<br/>dispatch-push"]
    RCPT["Edge Function<br/>check-receipts"]
  end
  EXPO["Expo push service<br/>to FCM and APNs"]
  P -->|"RPC: check_in, tick_dose, heartbeat"| DB
  F -->|"RPC + reads under RLS"| DB
  P & F --> A
  CRON --> ENG --> OUT
  CRON -->|"pg_net"| DISP
  DISP --> OUT
  DISP --> EXPO --> P & F
  CRON -->|"pg_net"| RCPT --> EXPO
```

### Components

1. **Mobile app (one binary, two roles).** Expo managed workflow, Expo Router, TypeScript strict. The role (parent, family, local backup) comes from the circle membership, not from a separate app. Parent mode is a single large-button screen. Family mode is the feed, alerts, reminders and settings.
2. **Database (Postgres on Supabase).** The source of truth for every contract. Tables are read through Row Level Security (RLS). Every write goes through a `SECURITY DEFINER` RPC function that checks membership and role, so clients never write tables directly.
3. **Escalation engine (`escalation_tick()`, SQL).** pg_cron calls it every minute. It is a pure function of the database state and an injectable `now` parameter. It moves each circle's day through the states below and writes rows to `notification_outbox`. It does no network I/O, so it is fully testable in SQL.
4. **Push dispatcher (Edge Function `dispatch-push`, TypeScript on Deno).** Triggered every minute by pg_cron through pg_net, and immediately by a database webhook on outbox insert. It claims pending outbox rows with `FOR UPDATE SKIP LOCKED`, sends them through the Expo push API (free, 600 notifications/second limit), stores the ticket and retries with backoff.
5. **Receipt checker (Edge Function `check-receipts`).** Every 15 minutes it fetches Expo push receipts, marks tokens that report `DeviceNotRegistered` as dead, and flags a recipient with no working token so the family feed can show "Priya hasn't got notifications on".
6. **Backups job (GitHub Actions, nightly).** `pg_dump` of the production database, encrypted with `age` to a key held only by the owner, kept as a 7-day workflow artifact in this private repo, plus a monthly restore drill into a local container. Needed because Supabase Free includes no automatic backups.

### Escalation state machine (per circle, per local day)

```
scheduled --(check-in received)--> done
scheduled --(deadline passed)--> parent_nudged          [outbox: second reminder to parent]
parent_nudged --(check-in)--> done
parent_nudged --(+1h)--> family_alerted                 [outbox: alert to every family member, overrides quiet hours]
family_alerted --(someone taps "I'll call")--> claimed  [outbox: "Ravi is calling" to the others]
family_alerted --(+30 min, nobody claimed)--> backup_alerted  [outbox: "please check on them" to local backups]
claimed | backup_alerted --(outcome recorded)--> resolved (fine | needs_help)
any open state --(late check-in arrives)--> done (alert auto-resolved, "checked in at 11:42, synced late")
```

Each transition is a row in `alert_events` (append-only), and the outbox row is inserted in the same transaction, so a crash can never send an alert without recording it or record one without sending it (transactional outbox). Timings come from `checkin_schedules` and are evaluated in the parent's IANA time zone with Postgres `AT TIME ZONE`, so daylight-saving changes are handled by the database, not by hand-written code.

### Reminders and medicine doses

- The server stores reminder rules (`reminders`: times of day, weekdays or every N days, start and end dates, paused flag). It does not pre-generate a row per dose.
- The parent's phone schedules **local notifications** for a rolling 48-hour window from those rules, re-synced on app open, on any rule change (silent push), and on every background wake. This works offline and respects the iOS limit of 64 pending local notifications per app. Rules firing at the same minute are merged into one notification.
- On Android 14+, exact alarms are denied by default for non-alarm apps, so reminders use inexact `setWindow`-style scheduling (within about 10 minutes), which is acceptable for medicine and check-in reminders. The **server-side** escalation engine, not the phone, is what guarantees a missed check-in is caught.
- A dose row (`dose_events`) is written when the parent ticks a dose or when the engine marks it missed after the window (default 2 hours). Missed doses appear in the feed only and send no push in v1 (PRD story 5).

### Offline and idempotency

Every client write carries a client-generated UUID (`client_id`). RPCs upsert on `client_id`, so retries from the parent's offline queue (persisted in SQLite) can never double-count a check-in or a dose. The server records both the device time (`checked_at_device`) and its own receipt time (`received_at`). The local day is decided from the device time in the parent's time zone, bounded to 26 hours before `received_at`, to block a wrong device clock from back-filling old days.

### Sign-in and identities

- **Family and local backups:** email one-time code, Sign in with Google, and Sign in with Apple (Apple requires its own option whenever Google sign-in is offered on iOS). Supabase's built-in email sender is limited to 2 emails per hour, so production uses a custom SMTP provider on its free tier.
- **Phone-number sign-in is deferred.** In India, sending OTP SMS requires TRAI DLT registration (about ₹5,900 for the entity plus ₹5,900 per sender ID) and roughly ₹0.15 to ₹0.45 per OTP, which breaks the $0 budget. It is a P1 item once there is a budget. The PRD's "phone number or email" decision is met with email now and phone later; this needs the owner's sign-off.
- **Parent device:** after the family creates an invite, the parent enters a 6-digit code. The app signs in anonymously (Supabase anonymous sign-in, rate-limited to 30 per hour per IP) and calls `redeem_invite(code)`, which binds that anonymous user to the circle as the parent. Codes are stored hashed, expire after 24 hours, are single-use, and lock after 5 wrong attempts per circle. A lost phone is handled by the family issuing a new code, which revokes the old parent device.

## Language choices

| Component | Language | Why this one | Type gate in CI |
|-----------|----------|--------------|-----------------|
| Mobile app | TypeScript (strict, `noUncheckedIndexedAccess`) | React Native is the only way to ship Android and iOS from one codebase in a sanctioned language | `tsc --noEmit` |
| Edge Functions | TypeScript (Deno) | Shares the generated database types and zod schemas with the app; IO-bound glue | `deno check` |
| Schema, RLS, RPC, escalation engine | SQL (PL/pgSQL) | Lives inside Postgres, so rules run next to the data under the same transaction; not a general-purpose service language | pgTAP tests + `supabase db lint` |

Two languages (TypeScript and SQL). No Go or Python: see Deviations.

## Contracts

| Boundary | Source of truth | Generated from it | Runtime check |
|----------|-----------------|-------------------|---------------|
| App and Edge Functions to database (tables, views, RPC signatures) | `supabase/migrations/*.sql` | `packages/db-types/database.ts` via `supabase gen types typescript` | zod schemas in `packages/contracts` for every RPC argument and result; CI fails if regenerated types differ from the committed file |
| Push payload (server to device) | `packages/contracts/push.ts` (zod) | shared by `dispatch-push` and the app's notification handler | zod parse on receipt; unknown payloads are dropped and logged |
| Reminder rule format | `packages/contracts/reminder-rule.ts` (zod) plus a SQL `CHECK` constraint mirroring it | used by the app scheduler, the voice parser and the server | both sides; a contract test round-trips fixtures through SQL and TS |

Push payloads carry only an event type, an alert id and the parent's display name. They never carry medicine names, moods or free text, because Expo and the OS push services relay them. The app fetches details under RLS after the user opens it.

## Data model (abridged)

`profiles` (user, display name, locale, time zone) · `circles` · `circle_members` (role: owner, family, parent, backup; quiet hours; notification channel) · `invites` (code hash, role, expiry, attempts) · `checkin_schedules` · `checkins` · `reminders` · `dose_events` · `device_heartbeats` (last seen, battery 0 to 1 or unknown, app version, push token) · `alerts` + `alert_events` (append-only) · `notification_outbox` · `audit_log` (append-only: who changed reminders, membership, schedules).

**RLS rules:** a member reads rows only for circles they belong to. A local backup reads only alerts addressed to them and the parent's display name, never medicines, moods or history. Only owners manage membership. Every RPC re-checks role inside the function. Deleting an account cascades through every row tied to it (`ON DELETE CASCADE`), and deleting a circle deletes all its health data.

## Privacy, security and compliance

- **US: FTC Health Breach Notification Rule** (amended 2024) covers health apps outside HIPAA, including unauthorised sharing. Consequences: no advertising or analytics SDKs that receive health data; a written breach-response runbook (`docs/ops/breach-response.md`) with the 60-day individual and FTC notice deadlines.
- **India: DPDP Act and Rules 2025** are phasing in over 12 to 18 months. Design for them now: a plain-language notice and explicit consent at sign-up (the parent consents on their own device), data erasure on request, a grievance contact in the app, and breach notification to users and the Data Protection Board.
- **No third-party crash or analytics SDK in v1.** Crash reports come from Play Console and App Store Connect only. Server logs never contain medicine names, moods or tokens.
- Secrets live in Supabase Vault and GitHub Actions secrets, never in the repo or the app bundle. The app ships only the publishable key, and RLS is what protects data.
- Dependency and secret scanning: Dependabot and GitHub secret scanning on; `npm audit` in CI at high severity.

## Free-tier fit and the real costs

| Item | Free limit | Our expected use (first 1,000 families) |
|------|-----------|------------------|
| Supabase database | 500 MB | about 50 MB/year (small rows) |
| Supabase monthly active users | 50,000 | about 3,000 to 4,000 |
| Edge Function invocations | 500,000/month | about 90,000 (2 cron jobs every minute + webhooks) |
| Expo push | free, 600/second | far below |
| GitHub Actions (private repo) | 2,000 minutes/month | CI plus nightly backup, about 1,200 |

**Costs that are not $0, flagged for the owner:**
- Apple Developer Program, $99/year, required to publish on the App Store.
- Google Play developer account, $25 one-time.
- Supabase Free pauses a project after 1 week of inactivity, has no automatic backups and no uptime guarantee. Daily check-ins keep it active and the nightly job covers backups, but before real families rely on it for safety, the recommendation is Supabase Pro at $25/month.

## Test strategy

| Component | Unit tests (named first) | Contract and integration tests | Real vs mocked |
|-----------|--------------------------|-------------------------------|----------------|
| Escalation engine (SQL) | pgTAP, table-driven over a frozen `now`: on-time check-in; missed then late check-in; nudge then family alert; claim; no claim leads to backup alert; outcome recorded; DST forward and back in `America/New_York`; parent in `Asia/Kolkata` with family in `America/Chicago`; schedule edited mid-day | runs against the real local Postgres in Docker | nothing mocked |
| RLS and RPCs | pgTAP: every table denies a non-member; backup cannot read doses or moods; parent cannot change membership; invite code expiry, single use and lockout; `client_id` idempotency | same | nothing mocked |
| Reminder scheduler (TS, pure) | Vitest: next occurrences across weekdays, every-N-days, end dates, DST, merge of same-minute rules, 48-hour window capped at 64 | contract test: fixtures parsed by zod and inserted through the SQL CHECK | OS notification API behind an interface, faked in tests |
| Voice reminder parser (TS, pure) | Vitest table per language (en, hi, es, te): times, "every night", weekdays, ambiguous input asks to confirm, a medicine name is never guessed | none | none |
| Dispatcher and receipts (Deno) | Deno tests: batching to 100 per request, retry with backoff, dead token handling, at-least-once with dedupe key | integration: local Supabase + a fake Expo endpoint (HTTP stub) | Expo API stubbed at HTTP |
| App screens | Jest + React Native Testing Library by role and text: parent button, feed states, "I'll call", confirm screens, large-text and Hindi rendering | none | Supabase client faked at the RPC boundary |
| Full flow | Maestro e2e on an Android emulator in CI: invite, redeem, check in, see it in the feed; miss, alert, claim, resolve (engine driven with a test clock RPC enabled only locally) | — | real local backend |

CI gates (all blocking): `tsc --noEmit`, `deno check`, ESLint, unit tests, pgTAP, generated-types drift check, i18n missing-key check across the four locales, `npm audit --audit-level=high`. Maestro runs on pull requests to `main`.

## Delivery slices

Each slice is one issue and one green PR.

0. **Contract slice (first, small).** Repo scaffold (Expo app, `packages/contracts`, `packages/db-types`, `supabase/`), CI with every gate above, all migrations for tables, RLS and RPC signatures with stub bodies, generated types, zod contracts. *Done when:* CI is green and pgTAP proves a non-member is denied on every table.
1. **Walking skeleton.** Family email sign-in, create circle, invite code, parent redeem on a second device, one-tap check-in, feed shows it. English only. *Done when:* the Maestro happy path passes.
2. **Escalation engine and push.** `escalation_tick`, outbox, `dispatch-push`, receipts, "I'll call", outcome, local backup alert, test alert. *Done when:* every pgTAP state test passes and a missed check-in reaches a real device in staging.
3. **Reminders and medicine ticks.** Templates library, family sets reminders remotely, rolling local notifications, dose ticks and missed marking. *Done when:* scheduler unit tests pass and a reminder fires offline on a test phone.
4. **Voice reminders.** Dictation plus parser plus confirm screen. *Done when:* the parser tables pass for all four languages and no medicine reminder saves without confirmation.
5. **Languages and accessibility.** i18n for en, hi, es, te; large text; 48 dp touch targets; contrast 4.5:1. *Done when:* the missing-key check passes and an accessibility audit on parent screens passes.
6. **Phone signals and time zones.** Heartbeat with battery and last seen; dual time zone display in the feed. *Done when:* the feed shows battery and last seen from a real device on both platforms.
7. **Privacy and operations.** Account and circle deletion, data export, consent screens, privacy policy, grievance contact, breach runbook, nightly encrypted backup and a restore drill, Google and Apple sign-in. *Done when:* a restore drill succeeds and deletion is proven by a pgTAP test.

**Dependency chain:** 0 → 1 → 2. Slices 3, 5, 6 and 7 build against slice 0's contract in parallel with 1 and 2. Slice 4 depends on 3, because it produces reminder rules. Longest chain: three links (0 → 1 → 2, or 0 → 3 → 4).

## Deviations from the default stack

- **No protobuf/gRPC, no Go service.** On a $0 budget there is no always-on server to host a gRPC service. Supabase provides the API (PostgREST and RPC functions) with typed contracts generated from the SQL schema, and zod at every boundary. Containment: if a long-running service is ever needed (for example SMS or WhatsApp check-ins), it is added in Go behind a `.proto` contract and talks to the database only through RPC functions.
- **Mobile instead of Next.js web.** The product is a phone app; React Native keeps it in TypeScript. No web frontend in v1.
- **SQL holds business logic (escalation engine).** Keeping the state machine inside Postgres gives one transaction for state plus outbox and needs no server. Containment: the engine is one schema (`engine`), fully pgTAP-tested, with network I/O kept in Edge Functions.
- **Docker is used for local development and CI only.** Production runs on managed Supabase and the app stores; there is nothing to containerise for production in v1.

## Rejected alternatives

- **Firebase (Firestore + Cloud Functions).** Scheduled Cloud Functions need the paid Blaze plan, and Firestore security rules are harder to test than SQL RLS with pgTAP. Supabase gives Postgres, cron and SQL tests at $0.
- **Flutter.** Good cross-platform choice, but Dart would be a third language outside the sanctioned set, and TypeScript lets the app, functions and contracts share one set of types.
- **Device-side miss detection (phone decides it missed).** Rejected: a dead, off or offline phone is exactly the case that matters, so detection must run on the server.

## What changes at 10x (10,000 families)

The database stays well under 500 MB, but monthly active users (about 35,000) approach the free limit and edge invocations stay flat because cron cost does not grow with users. Move to Supabase Pro, add read replicas only if the feed gets slow, and shard `escalation_tick` by time-zone bucket if a single run exceeds 10 seconds.

## Open items for the owner

1. Approve email + Google + Apple sign-in now, with phone-number sign-in deferred because of India's SMS registration cost.
2. Budget for Apple ($99/year) and Google Play ($25 once) before the first store release, and Supabase Pro ($25/month) before real families rely on alerts.

## Sources (checked 2026-12-06)

- Supabase pricing and free limits: https://supabase.com/docs/pricing
- Supabase scheduled Edge Functions (pg_cron + pg_net + Vault): https://supabase.com/docs/guides/functions/schedule-functions.md
- Supabase auth rate limits: https://supabase.com/docs/guides/auth/rate-limits
- Expo push FAQ (free, 600/second, receipts): https://docs.expo.dev/push-notifications/faq/
- Expo Battery SDK 58: https://docs.expo.dev/versions/latest/sdk/battery/
- Android 14 exact alarms: https://developer.android.com/about/versions/14/changes/schedule-exact-alarms
- iOS 64 pending local notifications (developer reports): https://developer.apple.com/forums/thread/860039
- FTC Health Breach Notification Rule update: https://www.ftc.gov/business-guidance/blog/2024/04/updated-ftc-health-breach-notification-rule-puts-new-provisions-place-protect-users-health-apps
- India DPDP Rules 2025 rollout: https://yourstory.com/2025/11/digital-personal-data-protection-dpdp-rules-2025-rollout-over-18-months
- India SMS OTP pricing and DLT: https://www.messagecentral.com/blog/sms-otp-pricing-india
