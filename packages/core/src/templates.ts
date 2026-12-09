import type { ReminderKind, ReminderRule } from '@family-checkin/contracts';

/**
 * One-tap reminder templates (PRD story 7): a family member picks one, adjusts the time if
 * needed and saves. Titles are translated by the app; medicine needs the real name typed or
 * spoken and confirmed, and appointment and bill need a date.
 */
export interface ReminderTemplate {
  kind: ReminderKind;
  times: string[];
  repeat: ReminderRule['repeat'];
  /** A medicine name must be entered and confirmed before saving. */
  needsName: boolean;
  /** A one-off reminder: the user picks the date. */
  needsDate: boolean;
}

export const REMINDER_TEMPLATES: readonly ReminderTemplate[] = [
  {
    kind: 'medicine',
    times: ['08:00', '20:00'],
    repeat: { type: 'daily' },
    needsName: true,
    needsDate: false,
  },
  {
    kind: 'water',
    times: ['10:00', '13:00', '16:00', '19:00'],
    repeat: { type: 'daily' },
    needsName: false,
    needsDate: false,
  },
  { kind: 'walk', times: ['07:00'], repeat: { type: 'daily' }, needsName: false, needsDate: false },
  {
    kind: 'blood_pressure',
    times: ['09:00'],
    repeat: { type: 'daily' },
    needsName: false,
    needsDate: false,
  },
  {
    kind: 'sugar',
    times: ['07:30'],
    repeat: { type: 'daily' },
    needsName: false,
    needsDate: false,
  },
  {
    kind: 'eye_drops',
    times: ['09:00', '21:00'],
    repeat: { type: 'daily' },
    needsName: false,
    needsDate: false,
  },
  {
    kind: 'appointment',
    times: ['10:00'],
    repeat: { type: 'once' },
    needsName: true,
    needsDate: true,
  },
  { kind: 'bill', times: ['10:00'], repeat: { type: 'once' }, needsName: true, needsDate: true },
  {
    kind: 'call_family',
    times: ['18:00'],
    repeat: { type: 'weekdays', days: [7] },
    needsName: false,
    needsDate: false,
  },
];

/** Builds a valid rule from a template, starting on `startDate` (the parent's local date). */
export function ruleFromTemplate(
  template: ReminderTemplate,
  startDate: string,
  overrides: { times?: string[]; date?: string } = {},
): ReminderRule {
  const start = template.needsDate ? (overrides.date ?? startDate) : startDate;
  const times = [...new Set(overrides.times ?? template.times)].sort();
  return {
    version: 1,
    times,
    repeat: template.repeat,
    startDate: start,
    endDate: template.repeat.type === 'once' ? start : null,
  };
}
