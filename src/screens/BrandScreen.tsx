/** Living style guide: open with #brand. Mirrors docs/brand-style-guide.md. */
import { Logo, LogoSymbol } from '../components/Logo';
import { Icon, type IconName } from '../components/Icon';
import { Avatar } from '../components/Avatar';
import { Button, Card, LiveBadge, ListRow, ProgressBar, SectionHeader, StatTile, Tag } from '../components/ui';
import { ChildSwitcherPill } from '../components/shell';
import { children } from '../data/demo';
import { tx } from '../i18n';

const colors = [
  { name: 'Navy', hex: '#0B1F3B', use: tx('screens.BrandScreen.0') },
  { name: 'Lime', hex: '#7CF23D', use: tx('screens.BrandScreen.1') },
  { name: 'Action blue', hex: '#3DA5FF', use: tx('screens.BrandScreen.2') },
  { name: 'Background', hex: '#F4F7FB', use: tx('screens.BrandScreen.3') },
  { name: 'White', hex: '#FFFFFF', use: tx('screens.BrandScreen.4') },
  { name: 'Live', hex: '#FF3B4E', use: tx('screens.BrandScreen.5') },
];

const icons: IconName[] = ['home', 'team', 'calendar', 'career', 'family', 'bell', 'ball', 'whistle', 'goal', 'live', 'car', 'pin', 'navigate', 'clock', 'chat', 'wallet', 'shield', 'star', 'bolt', 'user'];

export function BrandScreen({ onClose }: { onClose: () => void }) {
  return (
    <div className="ip-stack ip-brand">
      <div className="ip-screen-title">
        <div>
          <h1>{tx('screens.BrandScreen.6')}</h1>
          <p>{tx('screens.BrandScreen.7')}</p>
        </div>
        <Button variant="ghost" size="sm" icon="home" onClick={onClose}>
          {tx('screens.BrandScreen.8')}
        </Button>
      </div>

      <section>
        <SectionHeader title={tx('screens.BrandScreen.9')} />
        <Card>
          <div className="ip-brand-logo-light">
            <Logo height={56} />
          </div>
          <div className="ip-brand-logo-dark">
            <Logo height={56} tone="white" />
          </div>
          <p className="ip-footnote">{tx('screens.BrandScreen.10')}</p>
        </Card>
      </section>

      <section>
        <SectionHeader title={tx('screens.BrandScreen.11')} />
        <Card>
          <div className="ip-brand-icons">
            <figure>
              <LogoSymbol size={88} variant="light" />
              <figcaption>{tx('screens.BrandScreen.12')}</figcaption>
            </figure>
            <figure>
              <LogoSymbol size={88} variant="dark" />
              <figcaption>{tx('screens.BrandScreen.13')}</figcaption>
            </figure>
            <figure>
              <img src="./brand/app-icon-wordmark.svg" width={88} height={88} alt={tx('screens.BrandScreen.14')} />
              <figcaption>{tx('screens.BrandScreen.15')}</figcaption>
            </figure>
          </div>
        </Card>
      </section>

      <section>
        <SectionHeader title={tx('screens.BrandScreen.16')} />
        <div className="ip-swatches">
          {colors.map((c) => (
            <div key={c.hex} className="ip-swatch">
              <span style={{ background: c.hex }} />
              <strong>{c.name}</strong>
              <code>{c.hex}</code>
              <small>{c.use}</small>
            </div>
          ))}
        </div>
      </section>

      <section>
        <SectionHeader title={tx('screens.BrandScreen.17')} />
        <Card>
          <div className="ip-type-scale">
            <span style={{ fontSize: 28, fontWeight: 800 }}>{tx('screens.BrandScreen.18')}</span>
            <span style={{ fontSize: 22, fontWeight: 700 }}>{tx('screens.BrandScreen.19')}</span>
            <span style={{ fontSize: 18, fontWeight: 700 }}>{tx('screens.BrandScreen.20')}</span>
            <span style={{ fontSize: 16 }}>{tx('screens.BrandScreen.21')}</span>
            <span style={{ fontSize: 14, color: 'var(--ip-text-2)' }}>{tx('screens.BrandScreen.22')}</span>
            <span style={{ fontSize: 12, color: 'var(--ip-text-3)', fontWeight: 600 }}>{tx('screens.BrandScreen.23')}</span>
          </div>
        </Card>
      </section>

      <section>
        <SectionHeader title={tx('screens.BrandScreen.24')} />
        <Card>
          <div className="ip-icon-grid">
            {icons.map((n) => (
              <span key={n} title={n}>
                <Icon name={n} />
              </span>
            ))}
          </div>
        </Card>
      </section>

      <section>
        <SectionHeader title={tx('screens.BrandScreen.25')} />
        <Card>
          <div className="ip-stack ip-stack--tight">
            <div className="ip-btn-row">
              <Button>{tx('screens.BrandScreen.26')}</Button>
              <Button variant="secondary">{tx('screens.BrandScreen.27')}</Button>
            </div>
            <div className="ip-btn-row">
              <Button variant="lime" icon="career">{tx('screens.BrandScreen.28')}</Button>
              <Button variant="ghost">{tx('screens.BrandScreen.29')}</Button>
            </div>
            <div className="ip-tag-row">
              <Tag tone="navy">{tx('screens.BrandScreen.30')}</Tag>
              <Tag tone="blue">{tx('screens.BrandScreen.31')}</Tag>
              <Tag tone="lime">{tx('screens.BrandScreen.32')}</Tag>
              <Tag tone="warning">{tx('screens.BrandScreen.33')}</Tag>
              <LiveBadge />
            </div>
            <ChildSwitcherPill child={children[0]} onClick={() => {}} />
            <div className="ip-stats">
              <StatTile value={14} label={tx('screens.BrandScreen.34')} />
              <StatTile value={9} label={tx('screens.BrandScreen.35')} accent />
              <StatTile value={6} label={tx('screens.BrandScreen.36')} />
            </div>
            <ProgressBar label={tx('screens.BrandScreen.37')} value={78} delta={6} />
            <div className="ip-avatar-row">
              {children.map((c) => (
                <Avatar key={c.id} size={48} name={c.firstName} jersey={c.jersey} hair={c.hair} hairStyle={c.hairStyle} ring={c.id === 'noam'} />
              ))}
            </div>
          </div>
        </Card>
        <Card padded={false} className="ip-mt">
          <ListRow icon="car" title={tx('screens.BrandScreen.38')} subtitle={tx('screens.BrandScreen.39')} />
        </Card>
      </section>
    </div>
  );
}
