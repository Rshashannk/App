import type { ExpoConfig } from 'expo/config';

// E2E=1 builds talk to the local Supabase over plain HTTP (10.0.2.2 from the Android emulator),
// so only those builds allow cleartext traffic. Store builds never do.
const e2e = process.env.E2E === '1';

const config: ExpoConfig = {
  name: 'Family Check-in',
  slug: 'family-checkin',
  version: '0.1.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'light',
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'app.familycheckin.mobile',
  },
  android: {
    package: 'app.familycheckin.mobile',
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
    ['expo-notifications', { color: '#1F5FBF' }],
    ['expo-build-properties', { android: { usesCleartextTraffic: e2e } }],
  ],
  // Push tokens need the EAS project id. Set EAS_PROJECT_ID once the Expo account exists
  // (`eas init`); until then the app runs without push.
  extra: process.env.EAS_PROJECT_ID ? { eas: { projectId: process.env.EAS_PROJECT_ID } } : {},
};

export default config;
