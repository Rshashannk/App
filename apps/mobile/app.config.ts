import type { ExpoConfig } from 'expo/config';

// E2E=1 builds talk to the local Supabase over plain HTTP (10.0.2.2 from the Android emulator),
// so only those builds allow cleartext traffic. Store builds never do.
const e2e = process.env.E2E === '1';

// The EAS project this app builds under (expo.dev). Push tokens are issued for this project.
const EAS_PROJECT_ID = '445b3b3c-90f6-4f03-8558-a57ef2c19629'; // expo.dev: shashannks-team/mobileapp1

const config: ExpoConfig = {
  name: 'Family Check-in',
  slug: 'mobileapp1', // must match the EAS project
  owner: 'shashannks-team',
  version: '0.1.0',
  // Deep links (familycheckin://auth-callback) bring Google sign-in back to the app.
  scheme: 'familycheckin',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'light',
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'app.familycheckin.mobile',
    usesAppleSignIn: true,
  },
  android: {
    package: 'app.familycheckin.mobile',
    // Firebase config for Android push (FCM). EAS builds get it from the GOOGLE_SERVICES_JSON
    // file environment variable on expo.dev, so the file is never committed. Local and CI
    // builds without it still work; they just can't receive remote pushes.
    ...(process.env.GOOGLE_SERVICES_JSON
      ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON }
      : {}),
    adaptiveIcon: {
      backgroundColor: '#E6F4FE',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
  },
  web: { favicon: './assets/favicon.png' },
  plugins: [
    'expo-sqlite',
    'expo-apple-authentication',
    'expo-web-browser',
    // Background remote notifications let the silent "reminders changed" push wake the parent's phone.
    ['expo-notifications', { color: '#1F5FBF', enableBackgroundRemoteNotifications: true }],
    ['expo-build-properties', { android: { usesCleartextTraffic: e2e } }],
  ],
  extra: { eas: { projectId: EAS_PROJECT_ID } },
};

export default config;
