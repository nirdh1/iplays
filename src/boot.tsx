import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { LiveProvider } from './data/liveStore';
import { AuthProvider } from './auth/AuthContext';
import { InstallHint } from './components/InstallHint';
import { A11yMenu } from './components/A11yMenu';
import { PasswordNudge } from './components/PasswordSetup';
import { studioDemo } from './lib/supabase';
import { isNativeApp } from './lib/native';
import { startA11y } from './lib/a11y';

startA11y();

if (isNativeApp()) void import('./lib/nativeInit').then((m) => m.initNativeApp());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <LiveProvider>
        <App />
        {!studioDemo && <InstallHint />}
        {!studioDemo && <PasswordNudge />}
        <A11yMenu />
      </LiveProvider>
    </AuthProvider>
  </StrictMode>,
);
