import type { CapacitorConfig } from '@capacitor/cli';

/**
 * iPlays in Google Play and the App Store. The app ships the built web app (dist/) inside the
 * store package, so it opens without a network round trip and works like a real app; data comes
 * from the same Supabase backend as https://iplays.io. Build: npm run build:native, then npx cap sync.
 * See docs/app-stores/GUIDE.md.
 */
const config: CapacitorConfig = {
  appId: 'io.iplays.app',
  appName: 'iPlays',
  webDir: 'dist',
  backgroundColor: '#070b18',
  android: {
    // the app is HTTPS on Android (https://localhost), so cookies, storage and fetch behave as on the web
    allowMixedContent: false,
  },
  ios: {
    contentInset: 'automatic',
    backgroundColor: '#070b18',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 3000,
      launchAutoHide: false, // hidden by the app once it has drawn (src/lib/nativeInit.ts)
      backgroundColor: '#070b18',
      showSpinner: false,
    },
    // Live updates, self-hosted and manual (src/lib/liveUpdate.ts, scripts/build-live-bundle.mjs).
    // Nothing is sent to Capgo's servers: no auto-update server, no statistics.
    CapacitorUpdater: {
      autoUpdate: false,
      statsUrl: '',
      appReadyTimeout: 15000,
      resetWhenUpdate: true,
      autoDeletePrevious: true,
      autoDeleteFailed: true,
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
  },
};

export default config;
