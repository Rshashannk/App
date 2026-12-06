import { z } from 'zod';

/**
 * Reminder rule contract, version 1.
 * Mirrored in SQL by app_private.is_valid_reminder_rule(jsonb); the two are kept in step by
 * the shared fixtures in test/fixtures/reminder-rules.json (see scripts/gen-contract-sql-tests.mjs).
 */
const timeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'HH:MM, 24-hour');
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD')
  .refine(
    (s) =>
      !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) &&
      new Date(`${s}T00:00:00Z`).toISOString().startsWith(s),
    'valid calendar date',
  );

const repeat = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('daily') }),
  z.strictObject({
    type: z.literal('weekdays'),
    // ISO weekday numbers: 1 = Monday ... 7 = Sunday
    days: z
      .array(z.number().int().min(1).max(7))
      .min(1)
      .max(7)
      .refine((d) => new Set(d).size === d.length, 'no duplicate days'),
  }),
  z.strictObject({ type: z.literal('interval'), everyDays: z.number().int().min(2).max(365) }),
  z.strictObject({ type: z.literal('once') }),
]);

export const reminderRule = z
  .strictObject({
    version: z.literal(1),
    times: z
      .array(timeOfDay)
      .min(1)
      .max(12)
      .refine((t) => new Set(t).size === t.length, 'no duplicate times'),
    repeat,
    startDate: isoDate,
    endDate: isoDate.nullable(),
  })
  .refine((r) => r.endDate === null || r.endDate >= r.startDate, {
    message: 'endDate must not be before startDate',
    path: ['endDate'],
  })
  .refine((r) => r.repeat.type !== 'once' || r.endDate === null || r.endDate === r.startDate, {
    message: 'a once rule ends on its startDate',
    path: ['endDate'],
  });

export type ReminderRule = z.infer<typeof reminderRule>;
