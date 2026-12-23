/**
 * Terms of use (#terms) and privacy policy (#privacy): public pages, open signed in or out.
 * The text is a first version written for the product as it works today; it must be reviewed
 * by a lawyer before a paid launch (see docs/coach-upgrade-report.md).
 */
import { Logo } from '../components/Logo';
import { tx } from '../i18n';
import { textDir } from '../i18n/format';

export type LegalKind = 'terms' | 'privacy' | 'delete-account';
export const legalHash = (): LegalKind | null =>
  window.location.hash === '#terms' ? 'terms' : window.location.hash === '#privacy' ? 'privacy' : window.location.hash === '#delete-account' ? 'delete-account' : null;

const UPDATED = tx('screens.LegalPage.0');

const terms: [string, string[]][] = [
  [tx('screens.LegalPage.1'), [
    tx('screens.LegalPage.2'),
    tx('screens.LegalPage.3'),
  ]],
  [tx('screens.LegalPage.4'), [
    tx('screens.LegalPage.5'),
    tx('screens.LegalPage.6'),
    tx('screens.LegalPage.7'),
  ]],
  [tx('screens.LegalPage.8'), [
    tx('screens.LegalPage.9'),
    tx('screens.LegalPage.10'),
    tx('screens.LegalPage.11'),
  ]],
  [tx('screens.LegalPage.12'), [
    tx('screens.LegalPage.13'),
    tx('screens.LegalPage.14'),
  ]],
  [tx('screens.LegalPage.15'), [
    tx('screens.LegalPage.16'),
    tx('screens.LegalPage.17'),
    tx('screens.LegalPage.18'),
  ]],
  [tx('screens.LegalPage.19'), [
    tx('screens.LegalPage.20'),
  ]],
  [tx('screens.LegalPage.21'), [
    tx('screens.LegalPage.22'),
    tx('screens.LegalPage.23'),
  ]],
  [tx('screens.LegalPage.24'), [
    tx('screens.LegalPage.57'),
    tx('screens.LegalPage.26'),
  ]],
  [tx('screens.LegalPage.27'), [tx('screens.LegalPage.28')]],
];

const privacy: [string, string[]][] = [
  [tx('screens.LegalPage.29'), [
    tx('screens.LegalPage.30'),
    tx('screens.LegalPage.31'),
    tx('screens.LegalPage.32'),
    tx('screens.LegalPage.33'),
  ]],
  [tx('screens.LegalPage.34'), [
    tx('screens.LegalPage.35'),
    tx('screens.LegalPage.36'),
    tx('screens.LegalPage.37'),
    tx('screens.LegalPage.38'),
    tx('screens.LegalPage.39'),
  ]],
  [tx('screens.LegalPage.40'), [
    tx('screens.LegalPage.41'),
    tx('screens.LegalPage.42'),
    tx('screens.LegalPage.43'),
  ]],
  [tx('screens.LegalPage.44'), [
    tx('screens.LegalPage.45'),
  ]],
  [tx('screens.LegalPage.46'), [
    tx('screens.LegalPage.47'),
  ]],
  [tx('screens.LegalPage.48'), [
    tx('screens.LegalPage.58'), tx('screens.LegalPage.59'),
  ]],
  [tx('screens.LegalPage.27'), [tx('screens.LegalPage.50')]],
];

// Public page for Google Play's "account deletion URL": how to delete without the app.
const deletion: [string, string[]][] = [
  [tx('screens.LegalPage.60'), [
    tx('screens.LegalPage.61'),
  ]],
  [tx('screens.LegalPage.62'), [
    tx('screens.LegalPage.63'),
  ]],
  [tx('screens.LegalPage.64'), [
    tx('screens.LegalPage.65'),
    tx('screens.LegalPage.66'),
  ]],
  [tx('screens.LegalPage.67'), [
    tx('screens.LegalPage.68'),
    tx('screens.LegalPage.69'),
  ]],
];

export function LegalPage({ kind }: { kind: LegalKind }) {
  const sections = kind === 'terms' ? terms : kind === 'privacy' ? privacy : deletion;
  const title = kind === 'terms' ? tx('screens.LegalPage.51') : kind === 'privacy' ? tx('screens.LegalPage.52') : tx('screens.LegalPage.70');
  const back = () => (window.history.length > 1 ? window.history.back() : (window.location.hash = ''));
  return (
    <div className="ip-auth ip-legal" dir={textDir()} role="main">
      <div className="ip-auth-hero" style={{ paddingBottom: 32 }}>
        <Logo height={36} tone="white" />
      </div>
      <article className="ip-auth-card" style={{ marginTop: 0 }}>
        <h1>{title}</h1>
        <p className="ip-muted">{tx('screens.LegalPage.53')}{' '}{UPDATED}</p>
        {sections.map(([h, ps]) => (
          <section key={h}>
            <h2>{h}</h2>
            {ps.map((p) => <p key={p}>{p}</p>)}
          </section>
        ))}
        <p className="ip-muted">
          {kind === 'terms' ? <a href="#privacy">{tx('screens.LegalPage.54')}</a> : <a href="#terms">{tx('screens.LegalPage.55')}</a>}
        </p>
        <button type="button" className="ip-btn ip-btn--primary ip-btn--md ip-btn--block" onClick={back}><span>{tx('screens.LegalPage.56')}</span></button>
      </article>
    </div>
  );
}
