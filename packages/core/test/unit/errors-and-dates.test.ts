import { describe, expect, it } from 'vitest';
import { localDate, toAppError } from '../../src';

describe('toAppError', () => {
  it.each([
    [{ code: 'PT429', message: 'too_many_attempts' }, 'too_many_attempts'],
    [{ code: '42501', message: 'sign_in_required' }, 'sign_in_required'],
    [{ code: '42501', message: 'not_authenticated' }, 'not_authenticated'],
    [{ code: '42501', message: 'not_allowed' }, 'not_allowed'],
    [{ code: '23505', message: 'already_member' }, 'already_member'],
    [{ code: '23514', message: 'check violation' }, 'invalid_input'],
    [{ code: '', message: 'TypeError: Network request failed' }, 'network'],
    [{ code: '', message: 'FetchError: request timed out' }, 'network'],
    [{ code: 'XX000', message: 'internal' }, 'unknown'],
  ])('maps %o to %s', (error, kind) => {
    expect(toAppError(error).kind).toBe(kind);
  });

  it('only network errors are retryable', () => {
    expect(toAppError({ code: '', message: 'Network request failed' }).retryable).toBe(true);
    expect(toAppError({ code: '42501', message: 'not_allowed' }).retryable).toBe(false);
  });
});

describe('localDate', () => {
  it('uses the parent time zone, not UTC', () => {
    const instant = new Date('2026-12-07T20:00:00Z');
    expect(localDate(instant, 'Asia/Kolkata')).toBe('2026-12-08');
    expect(localDate(instant, 'America/Chicago')).toBe('2026-12-07');
  });
});
