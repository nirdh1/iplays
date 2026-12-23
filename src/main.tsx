import { StrictMode } from 'react';
import { useTranslation } from 'react-i18next';
import { createRoot } from 'react-dom/client';
import './theme/tokens.css';
import './theme/base.css';
import './theme/components.css';
import './theme/pro-night.css';
import './i18n';
import { App } from './App';
import { LiveProvider } from './data/liveStore';
import { AuthProvider } from './auth/AuthContext';
import { InstallHint } from './components/InstallHint';
import { PasswordNudge } from './components/PasswordSetup';
import { studioDemo } from './lib/supabase';

/**
 * Remount the app when the language changes, so every date, number and
 * direction-dependent layout is drawn again in the new language.
 */
function LanguageRoot({ children }: { children: React.ReactNode }) {
  const { i18n } = useTranslation();
  return <div key={i18n.language} style={{ display: 'contents' }}>{children}</div>;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LanguageRoot>
    <AuthProvider>
      <LiveProvider>
        <App />
        {!studioDemo && <InstallHint />}
        {!studioDemo && <PasswordNudge />}
      </LiveProvider>
    </AuthProvider>
    </LanguageRoot>
  </StrictMode>,
);
