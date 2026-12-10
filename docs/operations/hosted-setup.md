# Hosted setup (Supabase + Expo)

Status: in progress. The owner does the steps marked **(owner)**: they need dashboard access or a secret.
Secrets never go in the repo, in chat or in an issue.

| Thing | Value | Secret? |
|---|---|---|
| Supabase project ref | `pwrivhonjycgzvqjfumk` | no |
| Supabase URL | `https://pwrivhonjycgzvqjfumk.supabase.co` | no |
| Publishable key | in `apps/mobile/eas.json` | no (RLS protects data) |
| Service role key | Supabase dashboard only | **yes** |
| Database password | Supabase dashboard only | **yes** |
| Expo project | `shashannks-team/mobileapp1`, ID `445b3b3c-90f6-4f03-8558-a57ef2c19629` (in `apps/mobile/app.config.ts`) | no |

## 1. Database (Supabase GitHub integration) (owner)

Project Settings → Integrations → GitHub: repository `Rshashannk/App`, Supabase directory `supabase`,
production branch `main`. Every merge to `main` then applies new files in `supabase/migrations`.

No `supabase init` is needed: the repo already has `supabase/`. Linking the CLI
(`npx supabase link --project-ref pwrivhonjycgzvqjfumk`) is only needed to deploy by hand.

## 2. Auth settings (owner)

- Authentication → Sign In / Providers → **Allow anonymous sign-ins: on** (the parent's phone joins with a code).
- Authentication → Email: keep **Confirm email** on.
- Authentication → Email Templates: in **Magic Link** and **Confirm signup**, replace the link with the code,
  using the same text as `supabase/templates/otp.html` (it shows `{{ .Token }}`).
- Before real families: set up custom SMTP (the built-in sender allows about 2 emails an hour).
- Authentication → URL Configuration → **Redirect URLs**: add `familycheckin://auth-callback`
  (Google sign-in returns here). Without it, Google sign-in opens the browser and never comes back.

### Sign in with Google (owner)

1. Google Cloud Console → APIs & Services → OAuth consent screen: app name "Family Check-in",
   support email, scopes `email`, `profile`, `openid`. Publish it (Testing mode only lets listed testers in).
2. Credentials → Create credentials → OAuth client ID → **Web application**.
   Authorized redirect URI: `https://pwrivhonjycgzvqjfumk.supabase.co/auth/v1/callback`.
3. Supabase → Authentication → Sign In / Providers → **Google**: turn on, paste the Web client ID and
   secret into the dashboard (never into chat or the repo).

The app opens Google in the system browser (PKCE), so no Android SHA-1 or iOS client ID is needed.

### Sign in with Apple (owner, needs the $99/year Apple Developer account)

1. developer.apple.com → Identifiers → App ID `app.familycheckin.mobile` → enable **Sign in with Apple**.
2. Keys → new key with **Sign in with Apple** → download the `.p8` (only downloadable once). Note the Key ID
   and your Team ID.
3. Supabase → Authentication → Sign In / Providers → **Apple**: turn on, Client IDs =
   `app.familycheckin.mobile` (native sign-in needs no secret).
4. Edge Functions → Secrets, for revoking Apple tokens when someone deletes their account
   (App Store guideline 5.1.1(v)): `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_BUNDLE_ID=app.familycheckin.mobile`,
   `APPLE_PRIVATE_KEY` (the `.p8` contents). Until these are set, `revoke-apple` answers 503 and the account
   is still deleted.

Apple is offered only on iPhones (Android shows Google and email), which is what Apple's guideline 4.8 asks.

## 3. Edge Functions

Deploy `dispatch-push`, `check-receipts` and `revoke-apple` (if the GitHub integration does not deploy them):

```sh
npx supabase login
npm run functions:deploy
```

`SUPABASE_URL`, `SUPABASE_SECRET_KEYS` and `SUPABASE_PUBLISHABLE_KEYS` are provided to functions automatically
(the legacy `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_ANON_KEY` are still read as a fallback).
Optional: `EXPO_ACCESS_TOKEN` (Edge Functions → Secrets) if push security is turned on in Expo.

## 4. Turn on the push timer (owner, once)

pg_cron runs the escalation engine every minute from the first migration on. It only calls the Edge
Functions once Vault holds the project URL and a **secret API key**. Supabase is retiring the
JWT-based `service_role` key at the end of 2026, so use the new secret key (`sb_secret_...`).

1. Project Settings → API Keys → **Publishable and secret API keys** tab. Copy the `default`
   secret key (create the keys first if the tab offers **Create new API keys**).
2. In the SQL editor, paste it yourself (never into chat, an issue or the repo) and run:

```sql
select vault.create_secret('https://pwrivhonjycgzvqjfumk.supabase.co', 'project_url');
select vault.create_secret('<paste the sb_secret_ key here>', 'secret_key');
```

The key travels on the `apikey` header. `dispatch-push` and `check-receipts` run with
`verify_jwt = false` (set in `supabase/config.jsonc`) and check the key themselves
(`supabase/functions/_shared/auth.ts`). A Vault secret named `service_role_key` (the legacy JWT) still
works until it is removed: `delete from vault.secrets where name = 'service_role_key';`

Check it worked a minute later (expect 200):

```sql
select status_code, content, created from net._http_response order by created desc limit 4;
```

## 5. App builds (Expo)

- expo.dev → project → GitHub: repository `Rshashannk/App`, **base directory `apps/mobile`**.
- Android push, part 1: in Firebase, add an Android app with package `app.familycheckin.mobile` and download
  `google-services.json`. On expo.dev → project → Environment variables, add `GOOGLE_SERVICES_JSON`,
  type **File**, visibility **Secret**, for preview and production, and upload that file. Never commit it. (owner)
- Android push, part 2: Firebase → Project settings → Service accounts → Generate new private key, then upload
  that JSON as the FCM V1 service account key (expo.dev → Credentials → Android). (owner)
- iOS push and TestFlight: Apple Developer Program ($99/year), then an APNs key in Credentials. (owner)
- Build an installable Android test app: `npx eas build -p android --profile preview` (from `apps/mobile`).

## 6. Real-phone check for slice 2 (#5)

1. Family phone: sign in, create the circle, get a code. Parent phone: join, then do not check in.
2. In the SQL editor, bring the deadline close: `update checkin_schedules set remind_at = (now() at time zone 'Asia/Kolkata')::time - interval '119 minutes', family_alert_after_minutes = 15, backup_after_minutes = 10;`
   (use the parent's time zone).
3. Expect, a minute apart: parent nudge → family alert after 15 min → "I'll call" notifies the other
   family member → if unclaimed, the backup after 10 min.
4. Put the schedule back to the defaults afterwards (10:00, 120, 60, 30).
