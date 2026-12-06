# PRD: Daily family check-in (working name)

**Date:** 2026-12-06
**Status:** reviewed
**Owner:** Shashannk

## Problem

Adult children who live in another city or country can't tell, day to day, whether their parent is okay: up, well, and taking their medicines. Calls end with "all good, don't worry", so problems surface late. Families cope with daily phone calls, pill cups labelled by day, camera boxes, neighbours and fly-in visits.

Evidence (from the pain hunt and viability check, https://claude.ai/artifact/BhvbQqvPjvWQrgEvNU27bm):
- Caregivers ask for "an app/device to track if dad took meds" and pay for camera boxes to see doses (Mayo Clinic Connect, 2023 to 2025).
- Families pay for elder-care coordination in India (Samarth, Emoha) and in the US (Hero dispenser, $39.99 to $59.99 a month).
- Medisafe, a popular med-reminder app, became paid-only outside the US on 2026-01-01, pushing users to look for alternatives.
- China's "Are You Dead?" one-tap check-in app topped the paid chart in January 2026, showing people will use a daily tap.

Known weakness (viability check scored 2.85/5, pivot): free check-in apps already exist (Snug Safety, state phone programs), and the parent has to form a daily habit. The MVP must win on the family side and on low effort for the parent, not on the tap itself.

## Target user

- **Buyer and main user:** an adult child (roughly 25 to 50) living away from a parent aged 65+. Beachhead: Indian families with children in another city or abroad, plus US long-distance caregivers.
- **Parent:** 65+, owns a smartphone (often a low-cost Android), may prefer Hindi, does not want to feel watched.
- **Job:** "When I'm far away, I want to know my parent is okay today without nagging them, so I can stop worrying and step in early."

## Success metrics

| Metric | Baseline | Target (first 20 families, 4 weeks) |
|--------|----------|--------|
| Parent check-in rate: days with a check-in / days enrolled | unknown, instrument first | 70% or more |
| Families still active in week 4 | unknown | 40% or more |
| Missed check-ins where a family member responds within 2 hours | unknown | 80% or more |

## MVP scope: the core journey

A child sets up a family circle and invites their parent. Every day the parent gets a gentle reminder, taps "I'm okay" and ticks their medicines. The family sees a calm feed. If the parent misses the check-in, the app nudges the parent first, then alerts the family, and one family member claims "I'll call" so nobody panics in parallel.

### P0 stories

**Story 1, family setup and test alert.** As an adult child, I want to create a family circle, invite my parent, siblings and a local helper, and test that alerts reach everyone, so that we trust the safety net before we need it.
- [ ] A child signs up with a phone number or an email address and creates a circle with an invite code or link.
- [ ] A parent joins by entering the code, with no email, phone login or password.
- [ ] Siblings join as family; a neighbour, friend or helper can join as a "local backup" who only receives escalations.
- [ ] Any family member can send a test alert and see who received it.
- [ ] Each member can leave the circle, and the creator can remove a member.

**Story 2, daily check-in.** As a parent, I want one big "I'm okay" button and a reminder at my chosen time so that checking in takes a few seconds.
- [ ] The parent receives a notification at the time set for them (default 10:00 local).
- [ ] One tap on the home screen records the check-in with a timestamp.
- [ ] The parent can optionally pick a mood (good, okay, not great) after tapping.
- [ ] The check-in is saved even when offline and syncs when back online.
- [ ] Each check-in also shares the phone's battery level, so the family can tell a dead phone from a real problem.

**Story 3, medicine ticks.** As a parent or child, I want to list medicines with times so that the parent can tick each dose and the family can see it.
- [ ] A child or parent can add a medicine with name and one or more daily times.
- [ ] The parent gets a reminder at each dose time and can tick "taken".
- [ ] Untaken doses show as missed after a set window (default 2 hours).

**Story 4, family feed.** As an adult child, I want a calm daily feed so that I know at a glance whether today is fine.
- [ ] The feed shows today's check-in (time, mood) and each dose as taken, pending or missed.
- [ ] The last 7 days are visible as a simple history.
- [ ] Times show in the parent's local time, with the viewer's own time alongside (families across time zones).
- [ ] The feed shows "last seen" (last time the app was opened) and last known battery level.
- [ ] No notification is sent when everything is on time.

**Story 5, escalation ladder with "I'll call".** As an adult child, I want an alert only when something is missed, to let siblings know I'm handling it, and to reach someone nearby if none of us can, so that we respond fast without everyone panicking.
- [ ] If no check-in by the deadline (default reminder time + 2 hours), the parent gets a second reminder.
- [ ] If still none after 1 more hour, every family member gets a push alert that overrides their quiet hours.
- [ ] Any member can tap "I'll call"; others see who is handling it.
- [ ] The handler marks the outcome ("spoke to them, all fine" or "need help").
- [ ] If nobody taps "I'll call" within 30 minutes (configurable), the local backup gets a "please check on them" alert.
- [ ] A missed dose (not a missed check-in) shows in the feed but sends no push in v1.

**Story 6, easy for parents.** As a parent, I want large text and my language so that I can use the app without help.
- [ ] Parent screens use large text and buttons (at least 48x48 dp touch targets) and pass 4.5:1 contrast.
- [ ] All parent and family screens are available in English, Hindi, Spanish and Telugu; each member picks their own language.
- [ ] The app runs on Android 8+ and current iOS.

**Story 7, reminders for anything without typing.** As an adult child or parent, I want to set up reminders in a tap or by speaking, so that nobody has to type medicines and times by hand.
- [ ] A reminder library offers one-tap templates with default times: medicine, drink water, walk, blood pressure check, sugar test, eye drops, doctor appointment, pay a bill, call family.
- [ ] A family member can create, edit or pause any reminder for the parent from their own phone; the parent never has to type.
- [ ] A reminder can be created by speaking (phone dictation), for example "BP tablet every night at 9"; the app shows what it understood and asks to confirm before saving.
- [ ] Any reminder can repeat (daily, chosen weekdays, every N days, once) and can be copied for another day or another person.
- [ ] Medicine reminders are never saved without a person confirming the name and time.

## Later phases

- **P1, snap a prescription or medicine strip:** on-device text recognition fills the medicine name and times for a person to confirm. Free on-device recognition covers Latin and Devanagari scripts; Telugu support to confirm. Medicine-tracker reviewers call typing unlisted medicines "tedious" (Parkinson's UK panel on MyTherapy).
- **P1, import appointments:** add a doctor visit from a calendar invite, SMS or a photo of an appointment card.
- **P1, forward to remind:** share a WhatsApp message or SMS (for example a bill or an appointment text) into the app to turn it into a reminder.
- **P1, smart suggestions:** after a few days, suggest "same time tomorrow?" or "move your 9 PM reminder to 9:30, you usually tick it then".

- **P1, parent side on WhatsApp or SMS:** check in by replying "1", for parents who won't use an app. Highest-value follow-up if the in-app rate is low.
- **P1, "Call my family" button:** one big button that rings whichever family member is on duty, for parents who can't scroll a contact list (AgingCare: families want "only one button to push").
- **P1, helper arrived:** a maid or carer taps "arrived" on the parent's phone or with their own code, so the family knows the help showed up (Samarth: NRIs "can't confirm whether the helper arrived").
- **P1, appointments and doctor notes:** shared calendar of visits plus a notes field any member can fill after the visit, because parents often come home without knowing what the doctor said (AgingCare).
- **P1, shared family to-dos:** bills, refills, visits, claimed by one sibling so the load is visible and fair (VNS Health: "Very few families manage to divide caregiving evenly").
- **P1, emergency info card:** medicines, doctor, blood group, where the spare key is, shareable with a neighbour or responder.
- **P1, voice note or photo of the day:** frames the app as staying in touch, not monitoring.
- **P1, daily one-question check-in:** "Did you eat? Sleep well?" quick replies (Lifeline: ask specific questions, not "are you okay").
- **P1, weekly family digest:** one summary each Sunday.
- **P1, more languages:** Tamil, Marathi, Bengali, Gujarati.
- **P2, refill reminders.**
- **P2, paid family plan** (for example extra members, SMS fallback) once 5 to 10 families ask for it.

## Out of scope

- **Scam shield:** owner decided on 2026-12-06 to focus on the daily check-in.
- **Location tracking:** makes parents feel watched, which is the main adoption risk.
- **Fall detection and wearables:** hardware cost and medical-device rules; not $0.
- **Medical advice or dose recommendations:** regulated; the app only records what the family enters.
- **Calling emergency services:** liability; families call themselves.

## Decided

- Daily check-in, not scam shield, "enhanced version" (Shashannk, thread message 2026-12-06).
- Platforms: Android and iOS at launch (Shashannk, 2026-12-06).
- Parent joins with a code, no account; family members sign up with a phone number or email (Shashannk, 2026-12-06).
- Languages in v1: English, Hindi, Spanish, Telugu (Shashannk, 2026-12-06).
- Enhancements chosen from a caregiver pain hunt (Shashannk asked for it, 2026-12-06): local backup in the escalation ladder, outcome after "I'll call", test alert, battery and last-seen signals, time-zone aware feed. Others are listed under Later phases.
- Easy reminders for anything without manual typing: templates, family sets them remotely, voice (Shashannk, 2026-12-06).
- Repo: new private GitHub repo now, public under MIT at the first release (Shashannk, 2026-12-06).
- PRD first, build after tweet replies (Shashannk, 2026-12-06).
- Free and open source, $0 running budget (project standing preference).

## Open questions & assumptions

- Parents will tap daily for 2+ weeks (test: tweet replies plus the 10-family WhatsApp concierge test).
- A free tier (Firebase or Supabase) covers push and sync for the first 1,000 families. Phone-number sign-in sends SMS codes, which can cost money; email links are free. To confirm in the technical design.
- Battery level and "last seen" are readable on both Android and iOS without extra permissions. To confirm in the technical design.
- Health data (medicine names) needs a privacy policy and data deletion; HIPAA likely does not apply since we are not a covered entity, to confirm.
- Telugu and Hindi translations need a native speaker to review before release.
