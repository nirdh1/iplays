/**
 * #me — the signed-in user's own personal details (phone, WhatsApp, email,
 * address) and what other parents in the team may see. Opened from the
 * personal card behind the header avatar.
 */
import { Icon } from '../components/Icon';
import { Button, Card, SectionHeader } from '../components/ui';
import { useAuth } from '../auth/AuthContext';
import { MyCardEditor } from './ContactsSection';
import { GoogleLinkCard, PasswordCard } from '../components/PasswordSetup';
import { DeleteAccountCard } from '../components/DeleteAccountCard';
import '../theme/contacts.css';
import { tx } from '../i18n';

/** studio: opened from the studio menu, where there is no team contact list. */
export function MyDetailsScreen({ onBack, studio = false }: { onBack: () => void; studio?: boolean }) {
  const auth = useAuth();
  return (
    <div className="ip-stack">
      <div className="ip-backbar">
        <button type="button" className="ip-icon-btn ip-icon-btn--soft" aria-label={tx('screens.MyDetailsScreen.0')} onClick={onBack}>
          <Icon name="back" size={20} />
        </button>
        <h1>{tx('screens.MyDetailsScreen.1')}</h1>
        <span />
      </div>
      {auth.session ? (
        <section>
          <SectionHeader title={tx('screens.MyDetailsScreen.2')} icon="user" />
          <Card>
            <MyCardEditor teamSharing={!studio} />
          </Card>
        </section>
      ) : null}
      {auth.session ? (
        <>
          <PasswordCard />
          <GoogleLinkCard />
          <DeleteAccountCard />
        </>
      ) : (
        <Card>
          <p className="ip-muted">{tx('screens.MyDetailsScreen.3')}</p>
          {auth.enabled && (
            <Button variant="primary" size="sm" onClick={() => auth.setDemo(false)}>
              {tx('screens.MyDetailsScreen.4')}
            </Button>
          )}
        </Card>
      )}
    </div>
  );
}
