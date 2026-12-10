import { describe, expect, it } from 'vitest';
import { reminderRule, type ReminderRule } from '@family-checkin/contracts';
import {
  AppError,
  DoseQueue,
  MAX_LOCAL_NOTIFICATIONS,
  MemoryDoseStore,
  REMINDER_TEMPLATES,
  buildLocalSchedule,
  dosesForDay,
  firesOn,
  occurrences,
  ruleFromTemplate,
  slotText,
  wallTimeToInstant,
  type ReminderLike,
} from '../../src';

const rule = (r: Partial<ReminderRule> & Pick<ReminderRule, 'times'>): ReminderRule => ({
  version: 1,
  repeat: { type: 'daily' },
  startDate: '2026-12-01',
  endDate: null,
  ...r,
});
const iso = (ds: Date[]) => ds.map((d) => d.toISOString());
const reminder = (
  id: string,
  r: ReminderRule,
  extra: Partial<ReminderLike> = {},
): ReminderLike => ({
  id,
  kind: 'medicine',
  title: id,
  rule: r,
  paused: false,
  ...extra,
});

describe('wallTimeToInstant (matches Postgres AT TIME ZONE)', () => {
  it.each([
    ['2026-12-10', '08:00', 'Asia/Kolkata', '2026-12-10T02:30:00.000Z'],
    ['2026-12-10', '20:00', 'America/New_York', '2026-12-11T01:00:00.000Z'],
    // spring-forward gap: the offset from before the change (02:30 EST)
    ['2026-03-08', '02:30', 'America/New_York', '2026-03-08T07:30:00.000Z'],
    ['2026-03-29', '01:30', 'Europe/London', '2026-03-29T01:30:00.000Z'],
    // fall-back overlap: the later instant
    ['2026-11-01', '01:30', 'America/New_York', '2026-11-01T06:30:00.000Z'],
    ['2026-10-25', '01:30', 'Europe/London', '2026-10-25T01:30:00.000Z'],
    // ordinary times on transition days
    ['2026-03-08', '09:00', 'America/New_York', '2026-03-08T13:00:00.000Z'],
    ['2026-11-01', '09:00', 'America/New_York', '2026-11-01T14:00:00.000Z'],
  ])('%s %s in %s is %s', (date, time, tz, expected) => {
    expect(wallTimeToInstant(date, time, tz).toISOString()).toBe(expected);
  });
});

describe('occurrences', () => {
  it('daily times in the parent time zone', () => {
    const r = rule({ times: ['08:00', '20:00'] });
    expect(
      iso(
        occurrences(
          r,
          'Asia/Kolkata',
          new Date('2026-12-10T00:00Z'),
          new Date('2026-12-11T00:00Z'),
        ),
      ),
    ).toEqual(['2026-12-10T02:30:00.000Z', '2026-12-10T14:30:00.000Z']);
  });

  it('weekdays fire only on listed ISO weekdays (Mon, Wed, Fri)', () => {
    const r = rule({ times: ['09:00'], repeat: { type: 'weekdays', days: [1, 3, 5] } });
    const out = occurrences(r, 'UTC', new Date('2026-12-07T00:00Z'), new Date('2026-12-14T00:00Z'));
    expect(iso(out)).toEqual([
      '2026-12-07T09:00:00.000Z',
      '2026-12-09T09:00:00.000Z',
      '2026-12-11T09:00:00.000Z',
    ]);
  });

  it('interval rules count from the start date and stop at the end date', () => {
    const r = rule({
      times: ['10:00'],
      repeat: { type: 'interval', everyDays: 3 },
      endDate: '2026-12-10',
    });
    expect(
      iso(occurrences(r, 'UTC', new Date('2026-12-01T00:00Z'), new Date('2026-12-31T00:00Z'))),
    ).toEqual([
      '2026-12-01T10:00:00.000Z',
      '2026-12-04T10:00:00.000Z',
      '2026-12-07T10:00:00.000Z',
      '2026-12-10T10:00:00.000Z',
    ]);
  });

  it('a once rule fires once and nothing before the start date', () => {
    const r = rule({
      times: ['10:00'],
      repeat: { type: 'once' },
      startDate: '2026-12-12',
      endDate: '2026-12-12',
    });
    expect(
      occurrences(r, 'UTC', new Date('2026-12-01T00:00Z'), new Date('2026-12-31T00:00Z')),
    ).toHaveLength(1);
    expect(firesOn(r, '2026-12-11')).toBe(false);
  });

  it('keeps the same wall time across a daylight-saving change', () => {
    const r = rule({ times: ['09:00'], startDate: '2026-03-01' });
    const out = occurrences(
      r,
      'America/New_York',
      new Date('2026-03-07T00:00Z'),
      new Date('2026-03-10T00:00Z'),
    );
    expect(iso(out)).toEqual([
      '2026-03-07T14:00:00.000Z', // EST
      '2026-03-08T13:00:00.000Z', // EDT from the change day on
      '2026-03-09T13:00:00.000Z',
    ]);
  });

  it('the window is half-open: [from, to)', () => {
    const r = rule({ times: ['10:00'] });
    expect(
      occurrences(r, 'UTC', new Date('2026-12-10T10:00Z'), new Date('2026-12-11T10:00Z')),
    ).toHaveLength(1);
  });
});

describe('buildLocalSchedule', () => {
  const now = new Date('2026-12-10T00:00:00Z');

  it('schedules the next 48 hours, soonest first, skipping paused reminders', () => {
    const slots = buildLocalSchedule(
      [
        reminder('a', rule({ times: ['06:00'] })),
        reminder('p', rule({ times: ['07:00'] }), { paused: true }),
      ],
      'UTC',
      now,
    );
    expect(slots.map((s) => s.at.toISOString())).toEqual([
      '2026-12-10T06:00:00.000Z',
      '2026-12-11T06:00:00.000Z',
    ]);
  });

  it('merges reminders firing in the same minute into one notification', () => {
    const slots = buildLocalSchedule(
      [
        reminder('BP tablet', rule({ times: ['08:00'] })),
        reminder('Vitamin D', rule({ times: ['08:00'] })),
      ],
      'UTC',
      now,
      { windowHours: 24 },
    );
    expect(slots).toHaveLength(1);
    expect(slots[0]?.reminders.map((r) => r.id)).toEqual(['BP tablet', 'Vitamin D']);
    const first = slots[0];
    if (!first) throw new Error('expected a slot');
    expect(slotText(first)).toEqual({ title: '2 reminders', body: 'BP tablet, Vitamin D' });
  });

  it('never exceeds the 64 pending notification limit and keeps the soonest', () => {
    const times = [
      '00:30',
      '02:30',
      '04:30',
      '06:30',
      '08:30',
      '10:30',
      '12:30',
      '14:30',
      '16:30',
      '18:30',
      '20:30',
      '22:30',
    ];
    const many = ['a', 'b', 'c'].map((id, i) =>
      reminder(id, rule({ times: times.map((t) => t.replace(':30', `:${10 + i * 10}`)) })),
    );
    const slots = buildLocalSchedule(many, 'UTC', now, { cap: 500 });
    expect(slots).toHaveLength(MAX_LOCAL_NOTIFICATIONS);
    expect(slots[0]?.at.toISOString()).toBe('2026-12-10T00:10:00.000Z');
    const last = slots.at(-1)?.at.getTime() ?? 0;
    expect(last).toBeLessThan(Date.parse('2026-12-11T22:00:00Z'));
  });

  it('does not schedule a notification for this very instant', () => {
    const slots = buildLocalSchedule([reminder('a', rule({ times: ['00:00'] }))], 'UTC', now);
    expect(slots[0]?.at.toISOString()).toBe('2026-12-11T00:00:00.000Z');
  });
});

describe('dosesForDay', () => {
  it('marks taken, missed, pending and upcoming doses in the parent day', () => {
    const r = reminder('med', rule({ times: ['08:00', '13:00', '18:00', '21:00'] }));
    const water = reminder('water', rule({ times: ['09:00'] }), { kind: 'water' });
    const doses = dosesForDay(
      [r, water],
      [
        { reminderId: 'med', scheduledFor: '2026-12-10T02:30:00Z', status: 'taken' },
        { reminderId: 'med', scheduledFor: '2026-12-10T07:30:00.000Z', status: 'missed' },
      ],
      'Asia/Kolkata',
      new Date('2026-12-10T13:00:00Z'), // 18:30 IST
    );
    expect(doses.map((d) => d.state)).toEqual(['taken', 'missed', 'pending', 'upcoming']);
    expect(doses.every((d) => d.reminderId === 'med')).toBe(true);
  });
});

describe('templates', () => {
  it.each(REMINDER_TEMPLATES.map((t) => [t.kind, t] as const))(
    '%s builds a valid rule',
    (_kind, t) => {
      const r = ruleFromTemplate(t, '2026-12-10', { date: '2026-12-20' });
      expect(reminderRule.safeParse(r).success).toBe(true);
      if (t.needsDate) expect(r.startDate).toBe('2026-12-20');
    },
  );

  it('medicine templates require a confirmed name', () => {
    expect(REMINDER_TEMPLATES.find((t) => t.kind === 'medicine')?.needsName).toBe(true);
  });

  it('sorts and de-duplicates custom times', () => {
    const t = REMINDER_TEMPLATES[0];
    if (!t) throw new Error('expected a template');
    expect(ruleFromTemplate(t, '2026-12-10', { times: ['20:00', '08:00', '20:00'] }).times).toEqual(
      ['08:00', '20:00'],
    );
  });
});

describe('DoseQueue', () => {
  let n = 0;
  const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;

  it('keeps a tick on network failure and sends it later', async () => {
    let online = false;
    const sent: string[] = [];
    const queue = new DoseQueue(
      new MemoryDoseStore(),
      (d) => {
        if (!online) return Promise.reject(new AppError('network'));
        sent.push(d.reminderId);
        return Promise.resolve('dose');
      },
      id,
    );
    await queue.enqueue('med', new Date('2026-12-10T02:30:00Z'));
    expect((await queue.flush()).remaining).toBe(1);
    expect(await queue.pending()).toHaveLength(1);
    online = true;
    expect((await queue.flush()).sent).toHaveLength(1);
    expect(sent).toEqual(['med']);
    expect(await queue.pending()).toHaveLength(0);
  });

  it('drops a tick the server refuses for good (reminder deleted)', async () => {
    const queue = new DoseQueue(
      new MemoryDoseStore(),
      () => Promise.reject(new AppError('not_found')),
      id,
    );
    await queue.enqueue('gone', new Date());
    const result = await queue.flush();
    expect(result.dropped[0]?.error.kind).toBe('not_found');
    expect(await queue.pending()).toHaveLength(0);
  });
});
