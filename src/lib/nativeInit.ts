/** Start-up for the store app only (never runs in the browser). */
import { App } from '@capacitor/app';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { initNativePush } from './nativePush';
import { initLiveUpdates } from './liveUpdate';

export async function initNativeApp() {
  document.documentElement.classList.add('ip-native');
  await StatusBar.setStyle({ style: Style.Dark }).catch(() => undefined);
  // Android back button: go back inside the app; leave the app only from its first screen
  void App.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack) window.history.back();
    else void App.exitApp();
  });
  await initNativePush().catch(() => undefined);
  await SplashScreen.hide().catch(() => undefined);
  // after the first screen is up: confirms this bundle works, then looks for newer screens
  window.setTimeout(() => void initLiveUpdates().catch(() => undefined), 1500);
}
