import { describe, expect, it } from 'vitest';
import { ageOf, deviceHealth, dualTime, formatClock } from '../../src/time';

const at = new Date('2026-12-10T03:30:00Z'); // 9:00 AM in India, 10:30 PM (Dec 9) in New Jersey

describe('dualTime', () => {
  it("shows the parent's clock with the viewer's alongside", () => {
    expect(dualTime(at, 'Asia/Kolkata', 'America/New_York')).toEqual({
      parent: '9:00 AM',
      viewer: '10:30 PM',
    });
  });
  it('hides the second clock when both homes show the same time', () => {
    expect(dualTime(at, 'Asia/Kolkata', 'Asia/Calcutta').viewer).toBeNull();
    expect(dualTime(at, 'Europe/London', 'UTC').viewer).toBeNull(); // same offset in December
  });
  it('treats a half-hour offset difference as different', () => {
    expect(dualTime(at, 'Asia/Kolkata', 'Asia/Dhaka').viewer).toBe('9:30 AM');
  });
  it('follows daylight saving on the viewer side', () => {
    const summer = new Date('2026-07-10T03:30:00Z');
    expect(dualTime(summer, 'Asia/Kolkata', 'America/New_York').viewer).toBe('11:30 PM');
  });
  it('formats in the app language', () => {
    expect(formatClock(at, 'Asia/Kolkata', 'es')).toMatch(/^9:00/);
  });
});

describe('ageOf', () => {
  const now = new Date('2026-12-10T12:00:00Z');
  it.each([
    ['2026-12-10T11:59:30Z', { unit: 'now' }],
    ['2026-12-10T11:55:00Z', { unit: 'minutes', n: 5 }],
    ['2026-12-10T09:10:00Z', { unit: 'hours', n: 2 }],
    ['2026-12-09T00:00:00Z', { unit: 'hours', n: 36 }],
    ['2026-12-07T12:00:00Z', { unit: 'days', n: 3 }],
    ['2026-12-10T12:05:00Z', { unit: 'now' }], // phone clock slightly ahead
  ])('%s', (iso, want) => {
    expect(ageOf(new Date(iso), now)).toEqual(want);
  });
});

describe('deviceHealth', () => {
  const now = new Date('2026-12-10T12:00:00Z');
  it('flags a phone silent for more than a day and a battery under 20%', () => {
    expect(deviceHealth(new Date('2026-12-09T11:00:00Z'), 0.19, now)).toEqual({
      stale: true,
      lowBattery: true,
    });
    expect(deviceHealth(new Date('2026-12-09T13:00:00Z'), 0.2, now)).toEqual({
      stale: false,
      lowBattery: false,
    });
    expect(deviceHealth(new Date('2026-12-10T11:00:00Z'), null, now).lowBattery).toBe(false);
  });
});
