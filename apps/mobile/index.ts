import { registerRootComponent } from 'expo';

import App from './App';
// Defines the background task that re-syncs reminders on a silent push (must load first).
import './src/lib/reminder-sync';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
