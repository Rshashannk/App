import { describe, expect, it } from 'vitest';
import { pushPayload } from '../src/push';

const circleId = '7f1c2b8e-3a4d-4e5f-8a9b-0c1d2e3f4a5b';

describe('pushPayload contract', () => {
  it('accepts a minimal family alert', () => {
    expect(
      pushPayload.safeParse({ v: 1, type: 'family_alert', circleId, parentName: 'Amma' }).success,
    ).toBe(true);
  });
  it('rejects any extra field, so health data cannot be smuggled in', () => {
    const r = pushPayload.safeParse({
      v: 1,
      type: 'family_alert',
      circleId,
      medicine: 'Metformin',
    });
    expect(r.success).toBe(false);
  });
  it('rejects an unknown event type', () => {
    expect(pushPayload.safeParse({ v: 1, type: 'mood_update', circleId }).success).toBe(false);
  });
  it('rejects a parent name over 80 characters', () => {
    expect(
      pushPayload.safeParse({ v: 1, type: 'test_alert', circleId, parentName: 'x'.repeat(81) })
        .success,
    ).toBe(false);
  });
});
