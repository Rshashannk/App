# Privacy: data map, rights and release checklist

**Status:** built in issue #10. Product and legal wording still need review before the first public release.

## What we hold, and who can see it
| Data | Where | Who can read (RLS) | Health data? |
|---|---|---|---|
| Name, time zone, language | `profiles` | the person, and members of their circles | no |
| Check-ins (time, mood, battery) | `checkins` | owner, family, parent | **yes** |
| Reminders (incl. medicine names) and doses | `reminders`, `dose_events` | owner, family, parent | **yes** |
| Last seen, battery, app version | `device_heartbeats` | owner, family, parent | **yes** |
| Missed check-in alerts and their history | `alerts`, `alert_events` | circle members | **yes** |
| Who changed what | `audit_log` | owner, family | no |
| Push tokens | `push_tokens` | only the person | no |
| Privacy notice agreement | `consents` | only the person | no |
| Email address (family), Google or Apple account ID if used | `auth.users`, `auth.identities` | Supabase Auth only | no |

Pushes carry only the event type, ids and the parent's display name. They never contain health data (packages/contracts/src/push.ts).

## Consent
- The plain-language notice (`ConsentNotice`) is shown before anyone creates or joins a family. A parent agrees on their **own** phone.
- The server refuses `create_circle` and `redeem_invite` without a consent row for the current notice version (`consent_required`).
- To change the notice, bump `CONSENT_VERSION` in `packages/contracts/src/rpc.ts` and `app_private.current_consent_version()` in a new migration together. Everyone is then asked again before their next join.

## Rights
- **Access and portability:** Privacy & data, then "Download my data" (`export_my_data`), which produces JSON. A parent gets their own health data. Family members get their profile, memberships and actions. Push tokens and other people's data are never included.
- **Erasure:**
  - "Delete my account" (`delete_my_account`) leaves every circle. A parent leaving takes all their health data with them. The login is deleted, which cascades the profile, push tokens and consents. Audit rows stay but no longer name the person.
  - "Delete this family" (`delete_circle`, owner only) removes every row of the circle in every table. pgTAP checks every table that has a `circle_id`.
- **Leaving:** when the last owner leaves, the longest-standing family member becomes owner. If no owner or family member is left, the circle is deleted.
- **Backups** keep deleted data for up to 7 days, after which it is gone (artifact retention). Say this in the policy.

## Before the first store release (blocking)
- [ ] Set `EXPO_PUBLIC_PRIVACY_EMAIL` (grievance contact) and `EXPO_PUBLIC_PRIVACY_URL` (the published policy) in `apps/mobile/eas.json` for preview and production.
- [ ] Publish the policy from `docs/legal/privacy-policy.md` after review, at a public URL.
- [ ] Fill in the Play Console Data safety form and the App Store privacy labels from the table above. Health data is "collected, not shared, not sold". Data is encrypted in transit and deletion is available in the app.
- [ ] Native-speaker review of the Hindi and Telugu notice text.
- [ ] Set up the nightly backup secrets and run one real restore drill (docs/operations/backup-and-restore.md).
- [ ] Set the Apple revoke secrets (`APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_BUNDLE_ID`, `APPLE_PRIVATE_KEY`) before the App Store release, so deleting an account also revokes Sign in with Apple (guideline 5.1.1(v)). See docs/operations/hosted-setup.md.
