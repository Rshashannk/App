import { Platform } from 'react-native';
import * as Battery from 'expo-battery';
import Constants from 'expo-constants';
import { api } from './supabase';

/** Battery 0 to 1, or null when the phone cannot tell (simulators report -1). */
export async function batteryLevel(): Promise<number | null> {
  try {
    const level = await Battery.getBatteryLevelAsync();
    return level >= 0 && level <= 1 ? Math.round(level * 100) / 100 : null;
  } catch {
    return null;
  }
}

/**
 * Tells the family this phone is alive (issue #9): on open, on every foreground and after a
 * check-in. Best effort: an offline phone simply shows an older "last seen".
 */
export async function sendHeartbeat(circleId: string): Promise<void> {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return;
  try {
    await api.heartbeat({
      circleId,
      battery: await batteryLevel(),
      appVersion: (Constants.expoConfig?.version ?? '0.0.0').slice(0, 32),
      platform: Platform.OS,
    });
  } catch {
    // Not fatal: the next open or check-in tries again.
  }
}
