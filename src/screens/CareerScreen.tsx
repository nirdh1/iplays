/** Career overview preview — per child, season-level progress. */
import { Avatar } from '../components/Avatar';
import { CareerChart } from '../components/CareerChart';
import { Icon } from '../components/Icon';
import { Card, ProgressBar, SectionHeader, StatTile, Tag } from '../components/ui';
import type { Child } from '../data/demo';
import { tx } from '../i18n';
import { positionLabel } from '../i18n/positions';

export function CareerScreen({ child, onSwitchChild }: { child: Child; onSwitchChild: () => void }) {
  const c = child.career;
  const isBasket = child.sport === 'כדורסל';
  const goalsLabel = isBasket ? tx('screens.CareerScreen.0') : tx('screens.CareerScreen.1');
  const assistsLabel = isBasket ? tx('screens.CareerScreen.2') : tx('screens.CareerScreen.3');
  const perGame = c.appearances ? (c.goals / c.appearances).toFixed(1) : '0';
  return (
    <div className="ip-stack" key={child.id}>
      <Card tone="navy" className="ip-career-hero">
        <button type="button" className="ip-career-hero-id" onClick={onSwitchChild} aria-label={tx('screens.CareerScreen.4')}>
          <Avatar size={56} name={child.firstName} jersey={child.jersey} hair={child.hair} hairStyle={child.hairStyle} ring />
          <span>
            <strong>
              {child.firstName} {child.lastName}
            </strong>
            <span className="ip-on-navy-muted">
              #{child.number} · {positionLabel(child.position)} · {child.team}
            </span>
          </span>
          <Icon name="chevronDown" size={18} />
        </button>
        <div className="ip-career-hero-stats">
          <div>
            <strong>{c.appearances}</strong>
            <span>{tx('screens.CareerScreen.5')}</span>
          </div>
          <div>
            <strong className="ip-lime-text">{c.goals}</strong>
            <span>{goalsLabel}</span>
          </div>
          <div>
            <strong>{c.assists}</strong>
            <span>{assistsLabel}</span>
          </div>
          <div>
            <strong>{c.minutes}</strong>
            <span>{tx('screens.CareerScreen.6')}</span>
          </div>
        </div>
        <span className="ip-on-navy-muted">{tx('screens.CareerScreen.7')}{' '}{child.season} · {child.club}</span>
      </Card>

      <section>
        <SectionHeader title={tx('screens.CareerScreen.8')} icon="career" />
        <Card>
          <CareerChart data={c.monthly} goalsLabel={goalsLabel} assistsLabel={assistsLabel} />
          <div className="ip-stats ip-stats--compact">
            <StatTile value={perGame} label={tx('screens.CareerScreen.9', { v0: goalsLabel })} />
            <StatTile value={`${Math.round((c.minutes / Math.max(1, c.appearances)) * 10) / 10}`} label={tx('screens.CareerScreen.10')} />
          </div>
        </Card>
      </section>

      <section>
        <SectionHeader title={tx('screens.CareerScreen.11')} icon="bolt" />
        <Card>
          <div className="ip-progress-list">
            {c.attributes.map((a) => (
              <ProgressBar key={a.label} label={a.label} value={a.value} delta={a.delta} />
            ))}
          </div>
          <p className="ip-footnote">{tx('screens.CareerScreen.12')}</p>
        </Card>
      </section>

      <section>
        <SectionHeader title={tx('screens.CareerScreen.13')} icon="star" />
        <Card padded={false}>
          <ol className="ip-timeline">
            {c.highlights.map((h) => (
              <li key={h.date + h.title}>
                <span className={`ip-icon-tile ip-icon-tile--${h.icon === 'star' ? 'lime' : 'blue'}`}>
                  <Icon name={h.icon} size={20} />
                </span>
                <span className="ip-list-row-text">
                  <span className="ip-list-row-title">{h.title}</span>
                  <span className="ip-list-row-sub">{h.detail}</span>
                </span>
                <Tag>{h.date}</Tag>
              </li>
            ))}
          </ol>
        </Card>
      </section>
    </div>
  );
}
