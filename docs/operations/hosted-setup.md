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
| Expo project ID | `apps/mobile/app.config.ts` (`EAS_PROJECT_ID`) | no |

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

## 3. Edge Functions

Deploy `dispatch-push` and `check-receipts` (if the GitHub integration does not deploy them):

```sh
npx supabase login
npm run functions:deploy
```

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided to functions automatically.
Optional: `EXPO_ACCESS_TOKEN` (Edge Functions → Secrets) if push security is turned on in Expo.

## 4. Turn on the push timer (owner, once)

pg_cron runs the escalation engine every minute from the first migration on. It only calls the Edge
Functions once Vault holds these two secrets. Run this in the SQL editor, pasting the **service_role**
key yourself (Project Settings → API Keys; use the legacy `service_role` JWT, which is what the
functions compare against):

```sql
select vault.create_secret('https://pwrivhonjycgzvqjfumk.supabase.co', 'project_url');
select vault.create_secret('<paste the service_role key here>', 'service_role_key');
```

Check it worked a minute later:

```sql
select jobname, status, return_message, start_time
  from cron.job_run_details order by start_time desc limit 6;
```

## 5. App builds (Expo)

- expo.dev → project → GitHub: repository `Rshashannk/App`, **base directory `apps/mobile`**.
- Set the project ID in `apps/mobile/app.config.ts` (`EAS_PROJECT_ID`).
- Android push: upload an FCM V1 service account key (expo.dev → Credentials → Android). (owner)
- iOS push and TestFlight: Apple Developer Program ($99/year), then an APNs key in Credentials. (owner)
- Build an installable Android test app: `npx eas build -p android --profile preview` (from `apps/mobile`).

## 6. Real-phone check for slice 2 (#5)

1. Family phone: sign in, create the circle, get a code. Parent phone: join, then do not check in.
2. In the SQL editor, bring the deadline close: `update checkin_schedules set remind_at = (now() at time zone 'Asia/Kolkata')::time - interval '119 minutes', family_alert_after_minutes = 15, backup_after_minutes = 10;`
   (use the parent's time zone).
3. Expect, a minute apart: parent nudge → family alert after 15 min → "I'll call" notifies the other
   family member → if unclaimed, the backup after 10 min.
4. Put the schedule back to the defaults afterwards (10:00, 120, 60, 30).
