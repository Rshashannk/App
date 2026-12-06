import { describe, expect, it } from 'vitest';
import fixtures from './fixtures/reminder-rules.json';
import { reminderRule } from '../src/reminder-rule';

describe('reminderRule contract (shared fixtures with SQL)', () => {
  it.each(fixtures.valid)('accepts: $name', ({ rule }) => {
    expect(reminderRule.safeParse(rule).success).toBe(true);
  });
  it.each(fixtures.invalid)('rejects: $name', ({ rule }) => {
    expect(reminderRule.safeParse(rule).success).toBe(false);
  });
});
