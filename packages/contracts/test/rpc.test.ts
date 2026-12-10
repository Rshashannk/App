import { describe, expect, it } from 'vitest';
import { rpcArgs } from '../src/rpc';

const id = '7f1c2b8e-3a4d-4e5f-8a9b-0c1d2e3f4a5b';

describe('rpcArgs', () => {
  it('only accepts the four app languages', () => {
    expect(rpcArgs.set_my_locale.safeParse({ p_locale: 'te' }).success).toBe(true);
    expect(rpcArgs.set_my_locale.safeParse({ p_locale: 'fr' }).success).toBe(false);
  });
  it('rejects an invite code that is not 6 digits', () => {
    expect(
      rpcArgs.redeem_invite.safeParse({
        p_code: '12345',
        p_display_name: 'Amma',
        p_time_zone: 'Asia/Kolkata',
        p_locale: 'hi',
      }).success,
    ).toBe(false);
  });
  it('accepts a check-in with null mood and battery', () => {
    expect(
      rpcArgs.check_in.safeParse({
        p_circle_id: id,
        p_client_id: id,
        p_checked_at: '2026-12-07T10:02:00+05:30',
        p_mood: null,
        p_battery: null,
      }).success,
    ).toBe(true);
  });
  it('rejects battery above 1', () => {
    expect(
      rpcArgs.heartbeat.safeParse({
        p_circle_id: id,
        p_battery: 1.5,
        p_app_version: '1.0.0',
        p_platform: 'ios',
      }).success,
    ).toBe(false);
  });
  it('does not let a client resolve an alert as checked_in_late (server-only outcome)', () => {
    expect(
      rpcArgs.resolve_alert.safeParse({ p_alert_id: id, p_outcome: 'checked_in_late' }).success,
    ).toBe(false);
  });
});
