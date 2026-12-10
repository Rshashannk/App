# Breach response

**Owner:** the founder (until a team exists) · **Last checked against the rules:** 2026-12-10

This plan covers any unauthorised access to, or loss of, personal data in Family Check-in: the Supabase database, backups, Edge Function logs, push provider accounts, EAS and GitHub. The app holds **health data** (check-ins, medicine reminders and ticks, battery and last seen, alerts), so two regimes apply to most incidents:

- **US: FTC Health Breach Notification Rule** (16 CFR Part 318, amended 2024). It covers health apps that are not covered by HIPAA. A "breach" includes an unauthorised *disclosure*, not only a hack.
- **India: Digital Personal Data Protection Act 2023 and the DPDP Rules 2025** (Rule 7).

Get legal advice early. This document is a checklist, not legal advice.

## First hour
1. **Contain:**
   - Rotate whatever leaked: the Supabase service role key and DB password, the Expo access token, the FCM/APNs keys, the Brevo SMTP key and the GitHub tokens.
   - Revoke sessions if accounts are affected (Supabase Auth, Sign out all users).
   - Disable the affected Edge Function or cron job.
2. **Preserve evidence:** export the Supabase logs (API, Postgres, Auth), the GitHub audit log and the EAS build logs. Note the times in UTC.
3. **Open a private incident record** (a private document, not a public GitHub issue). Record: when it was discovered, by whom, what is known and what was done.

## First 24 hours: scope
- Which people are affected, and how many in each US state, and how many in India?
- What data was involved? Is it health data (see docs/operations/privacy.md)?
- Was the data encrypted and the key not exposed? Note that backups are age-encrypted.
- Is it still happening?

## India (DPDP Rules 2025, Rule 7)
- **Data Protection Board:** send an intimation **without delay**, covering the nature, extent, timing, location and likely impact of the breach.
- Within **72 hours** of becoming aware, send the Board a detailed report covering:
  - updated facts and the circumstances and reasons for the breach
  - mitigation taken or proposed
  - findings on who caused it
  - steps to prevent a repeat
  - a report on the notices sent to people

  The Board may allow more time on a written request.
- **Each affected person:** notify them **without delay**, through their account (in-app) or their registered contact. The notice covers what happened, its scope and timing, the likely consequences, what we are doing, what they can do, and a contact who can answer questions.

## United States (FTC Health Breach Notification Rule)
- **Individuals:** notify them without unreasonable delay and **no later than 60 calendar days** after discovery. The notice must include:
  - what happened, the breach date and the discovery date
  - the types of health information involved
  - steps people can take
  - what we are doing
  - at least two ways to contact us (for example email and in-app)

  If we notify by email, we must also use text, an in-app message or a banner.
- **FTC:**
  - 500 or more people affected: notify the FTC at the same time as individuals (within 60 days), on the FTC's online form.
  - Fewer than 500: log the breach and report it within 60 days after the end of the calendar year.
- **Media:** if 500 or more residents of one state, DC or a territory are affected, notify prominent media outlets there within 60 days.
- Check state breach laws too, especially California, Washington (My Health My Data Act) and others. Their timelines can be shorter.

## Notify through the app
- In-app message: a banner on the home screens. Add a server-driven notice row if needed.
- A push saying only "Important update about your account, open the app". Never put details in a push.
- Email to family members with an account. Parents usually have no email, so in-app plus the family member's help.

## After
- Write a post-incident review (what happened, timeline, root cause, fixes) within 2 weeks.
- Add a regression test or check for the cause.
- Update this document and docs/operations/privacy.md.

## Contacts to fill in before launch
| Role | Who | How |
|---|---|---|
| Incident owner | (founder) | |
| Grievance contact shown in the app | | `EXPO_PUBLIC_PRIVACY_EMAIL` |
| Legal counsel (US) | | |
| Legal counsel (India) | | |

Sources:
- [FTC: Complying with the Health Breach Notification Rule](https://www.ftc.gov/business-guidance/resources/complying-ftcs-health-breach-notification-rule-0)
- [Federal Register, 2024 amendments](https://www.federalregister.gov/documents/2024/05/30/2024-10855/health-breach-notification-rule)
- [DPDP Rules 2025, Rule 7](https://www.dpdpa.com/dpdparules/rule7.html)
