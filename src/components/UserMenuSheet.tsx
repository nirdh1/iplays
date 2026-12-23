/**
 * The personal card behind the avatar in the header: who is signed in, and
 * one tap to personal details, the account, club/admin panels, help and sign-out.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LanguagePicker } from '../i18n/LanguagePicker';
import { BottomSheet } from './shell';
import { InitialsAvatar } from './Avatar';
import { Button, Card, ListRow } from './ui';
import { useAuth } from '../auth/AuthContext';
import { isPlatformAdmin } from '../lib/ifaApi';
import type { AccountType } from '../lib/api';


export function UserMenuSheet({ open, onClose, name }: { open: boolean; onClose: () => void; name: string }) {
  const { t } = useTranslation();
  const auth = useAuth();
  const signedIn = !!auth.session;
  const [superAdmin, setSuperAdmin] = useState(false);
  useEffect(() => {
    if (open && signedIn) void isPlatformAdmin().then(setSuperAdmin);
  }, [open, signedIn]);

  const go = (hash: string) => {
    onClose();
    window.location.hash = hash;
    window.scrollTo({ top: 0 });
  };

  const kinds: AccountType[] = auth.profile?.account_types?.length ? auth.profile.account_types : ['parent'];
  const roles = [...kinds.map((k) => t(`userMenu.kind.${k}`)), ...(superAdmin ? [t('userMenu.kind.admin')] : [])].join(' · ');
  const contact = auth.profile?.phone ? `+${auth.profile.phone.replace(/^\+/, '')}` : auth.profile?.email ?? auth.session?.user.email ?? '';

  return (
    <BottomSheet open={open} onClose={onClose} title={t('userMenu.title')}>
      <div className="ip-stack">
        <Card>
          <div className="ip-account">
            <InitialsAvatar name={name} size={56} />
            <span className="ip-list-row-text">
              <span className="ip-list-row-title">{name}</span>
              {signedIn ? (
                <>
                  <span className="ip-list-row-sub">{roles}</span>
                  {contact && (
                    <bdi className="ip-list-row-sub" dir="ltr">
                      {contact}
                    </bdi>
                  )}
                </>
              ) : (
                <span className="ip-list-row-sub">{t('userMenu.demo')}</span>
              )}
            </span>
          </div>
        </Card>

        {signedIn ? (
          <Card padded={false}>
            <ListRow icon="user" iconTone="blue" title={t('userMenu.me')} subtitle={t('userMenu.meSub')} onClick={() => go('me')} />
            <ListRow icon="family" iconTone="blue" title={t('userMenu.family')} subtitle={t('userMenu.familySub')} onClick={() => go('family')} />
            {kinds.includes('club') && <ListRow icon="shield" iconTone="navy" title={t('userMenu.club')} subtitle={t('userMenu.clubSub')} onClick={() => go('club')} />}
            <ListRow icon="calendar" iconTone="blue" title={t('userMenu.private')} subtitle={t('userMenu.privateSub')} onClick={() => go('private-coach/parent')} />
            <ListRow icon="whistle" iconTone="navy" title={t('userMenu.coach')} subtitle={t('userMenu.coachSub')} onClick={() => go('private-coach')} />
            {superAdmin && <ListRow icon="shield" iconTone="lime" title={t('userMenu.admin')} subtitle={t('userMenu.adminSub')} onClick={() => go('admin')} />}
            <ListRow icon="chat" iconTone="lime" title={t('userMenu.contact')} subtitle={t('userMenu.contactSub')} onClick={() => go('feedback')} />
          </Card>
        ) : (
          <Card padded={false}>
            <ListRow icon="chat" iconTone="lime" title={t('userMenu.contact')} subtitle={t('userMenu.contactSubGuest')} onClick={() => go('feedback')} />
          </Card>
        )}

        <LanguagePicker />

        {signedIn ? (
          <Button
            variant="ghost"
            block
            onClick={() => {
              onClose();
              void auth.signOut();
            }}
          >
            {t('userMenu.signOut')}
          </Button>
        ) : (
          auth.enabled && (
            <Button
              variant="primary"
              block
              onClick={() => {
                onClose();
                auth.setDemo(false);
              }}
            >
              {t('userMenu.signIn')}
            </Button>
          )
        )}
      </div>
    </BottomSheet>
  );
}
