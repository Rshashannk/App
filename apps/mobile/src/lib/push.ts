import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { alertApi } from './supabase';

// Alerts must be noticed: show them in the foreground too, with sound.
Notifications.setNotificationHandler({
  handleNotification: () =>
    Promise.resolve({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
});

export type PushSetup = 'registered' | 'denied' | 'unavailable';

/**
 * Asks for notification permission, creates the Android "alerts" channel (high importance, so a
 * missed check-in is heard) and registers this device's Expo push token with the server.
 */
export async function setUpPush(): Promise<PushSetup> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('alerts', {
      name: 'Missed check-in alerts',
      importance: Notifications.AndroidImportance.MAX,
      sound: 'default',
      vibrationPattern: [0, 400, 200, 400],
    });
    await Notifications.setNotificationChannelAsync('reminders', {
      name: 'Reminders',
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
    });
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Updates',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }

  const projectId: unknown = Constants.expoConfig?.extra?.eas?.projectId;
  if (!Device.isDevice || typeof projectId !== 'string') return 'unavailable';

  const existing = await Notifications.getPermissionsAsync();
  const status = existing.granted
    ? existing.status
    : (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return 'denied';

  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  await alertApi.registerPushToken(token, Platform.OS === 'ios' ? 'ios' : 'android');
  return 'registered';
}
