import type { ReminderRule } from '@family-checkin/contracts';
import { t } from '../strings';

/** "Every day · 08:00, 20:00" */
export function describeRule(rule: Pick<ReminderRule, 'times' | 'repeat' | 'startDate'>): string {
  const times = rule.times.join(', ');
  switch (rule.repeat.type) {
    case 'daily':
      return `${t.daily} · ${times}`;
    case 'once':
      return `${t.onceOn(rule.startDate)} · ${times}`;
    case 'interval':
      return `${t.everyNDays(rule.repeat.everyDays)} · ${times}`;
    case 'weekdays':
      return `${t.onDays(rule.repeat.days.map((d) => t.weekdayShort[d - 1] ?? '').join(', '))} · ${times}`;
  }
}
