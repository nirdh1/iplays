/**
 * Home — child-first. Everything on this screen is scoped to the selected child.
 * Order: child card → next match → next training → live/goals → week →
 * carpool → community → career snapshot.
 */
import { useState } from 'react';
import { Avatar, InitialsAvatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { Button, Card, ListRow, LiveBadge, MetaRow, ProgressBar, Scoreline, SectionHeader, StatTile, Tag, TeamCrest } from '../components/ui';
import { today, weekDays, type Child, type EventKind } from '../data/demo';
import { useLive } from '../data/liveStore';
import type { TabId } from '../components/shell';
import { tx } from '../i18n';

const kindLabel: Record<EventKind, string> = { match: tx('screens.HomeScreen.0'), team: tx('screens.HomeScreen.1'), private: tx('screens.HomeScreen.2') };
const kindTone: Record<EventKind, 'navy' | 'blue' | 'lime'> = { match: 'navy', team: 'blue', private: 'lime' };

export function HomeScreen({ child, onNavigate, onSwitchChild, onOpenMatch }: { child: Child; onNavigate: (t: TabId) => void; onSwitchChild: () => void; onOpenMatch: () => void }) {
  return (
    <div className="ip-stack" key={child.id}>
      <ChildCard child={child} onCareer={() => onNavigate('career')} onSwitch={onSwitchChild} />
      <NextMatchCard child={child} />
      <NextTrainingCard child={child} />
      <LiveCard child={child} onOpen={onOpenMatch} />
      <WeekCard child={child} onOpen={() => onNavigate('calendar')} />
      <CarpoolCard child={child} onOpen={() => onNavigate('family')} />
      <CommunityCard child={child} onOpen={() => onNavigate('team')} />
      <CareerSnapshot child={child} onOpen={() => onNavigate('career')} />
      <p className="ip-tagline">
        <span dir="ltr">iPlays</span>{' '}{tx('screens.HomeScreen.3')}
      </p>
    </div>
  );
}

/* 0 — Selected child */
function ChildCard({ child, onCareer, onSwitch }: { child: Child; onCareer: () => void; onSwitch: () => void }) {
  const m = child.nextMatch;
  return (
    <Card tone="navy" className="ip-child-card" as="section" aria-label={tx('screens.HomeScreen.4', { v0: child.firstName })}>
      <div className="ip-child-card-top">
        <button type="button" className="ip-child-card-photo" onClick={onSwitch} aria-label={tx('screens.HomeScreen.5')}>
          <Avatar size={76} name={child.firstName} jersey={child.jersey} hair={child.hair} hairStyle={child.hairStyle} ring />
          <span className="ip-jersey-no">{child.number}</span>
        </button>
        <div className="ip-child-card-id">
          <h1>
            {child.firstName} {child.lastName}
          </h1>
          <p>{child.club}</p>
          <p className="ip-on-navy-muted">
            {child.team}{' '}{tx('screens.HomeScreen.6')}{' '}{child.season}
          </p>
        </div>
      </div>

      <div className="ip-child-card-next">
        <span className="ip-on-navy-muted">{tx('screens.HomeScreen.7')}</span>
        <strong>
          {tx('screens.HomeScreen.8')}{' '}{m.home === child.club ? m.away : m.home}
        </strong>
        <span>
          {m.dateLabel} · {m.kickoff}
        </span>
      </div>

      {child.notifications.length > 0 && (
        <ul className="ip-child-notes">
          {child.notifications.map((n) => (
            <li key={n.id} className={n.tone === 'action' ? 'is-action' : ''}>
              <span className="ip-note-dot" aria-hidden />
              <span>{n.text}</span>
              <time>{n.time}</time>
            </li>
          ))}
        </ul>
      )}

      <Button variant="lime" block icon="career" onClick={onCareer}>
        {tx('screens.HomeScreen.9')}{' '}{child.firstName}
      </Button>
    </Card>
  );
}

/* 1 — Next match */
function NextMatchCard({ child }: { child: Child }) {
  const m = child.nextMatch;
  const isLiveNow = child.live?.status === 'live';
  return (
    <section>
      <SectionHeader title={tx('screens.HomeScreen.7')} icon="ball" action={tx('screens.HomeScreen.10')} />
      <Card>
        <div className="ip-match-meta">
          <span className="ip-muted">{m.competition}</span>
          {isLiveNow ? <LiveBadge /> : <Tag tone="navy">{m.dateLabel}</Tag>}
        </div>
        <div className="ip-match-teams">
          <div className="ip-match-team">
            <TeamCrest name={m.homeShort} tone={m.home === child.club ? 'blue' : 'neutral'} />
            <span>{m.home}</span>
          </div>
          <div className="ip-match-time">
            <strong>{m.kickoff}</strong>
            <span className="ip-muted">{tx('screens.HomeScreen.11')}</span>
          </div>
          <div className="ip-match-team">
            <TeamCrest name={m.awayShort} tone={m.away === child.club ? 'blue' : 'neutral'} />
            <span>{m.away}</span>
          </div>
        </div>
        <div className="ip-divider" />
        <MetaRow icon="pin">
          {m.venue} · {m.address}
        </MetaRow>
        <MetaRow icon="clock">{tx('screens.HomeScreen.12')}{' '}{m.arrival}</MetaRow>
        <div className="ip-btn-row">
          <Button variant="primary" icon="navigate">
            {tx('screens.HomeScreen.13')}
          </Button>
          <Button variant="secondary" icon="check">
            {tx('screens.HomeScreen.14')}
          </Button>
        </div>
      </Card>
    </section>
  );
}

/* 2 — Next training */
function NextTrainingCard({ child }: { child: Child }) {
  const t = child.nextTraining;
  return (
    <section>
      <SectionHeader title={tx('screens.HomeScreen.15')} icon="whistle" />
      <Card className="ip-training">
        <div className={`ip-date-tile ip-date-tile--${kindTone[t.kind]}`}>
          <span>{t.dateLabel}</span>
          <strong>{t.time.split('–')[0]}</strong>
        </div>
        <div className="ip-training-body">
          <div className="ip-training-title">
            <strong>{t.title}</strong>
            <Tag tone={kindTone[t.kind]}>{kindLabel[t.kind]}</Tag>
          </div>
          <span className="ip-muted">
            {t.time} · {t.place}
          </span>
          <span className="ip-muted">{t.coach}</span>
          <span className="ip-training-bring">
            <Icon name="check" size={16} />{' '}{tx('screens.HomeScreen.16')}{' '}{t.bring}
          </span>
        </div>
      </Card>
    </section>
  );
}

/* 3 — Live match / goal notifications */
function LiveCard({ child, onOpen }: { child: Child; onOpen: () => void }) {
  const { live: l } = useLive(child.id);
  if (!l) return null;
  const live = l.status === 'live';
  return (
    <section>
      <SectionHeader title={live ? tx('screens.HomeScreen.17') : tx('screens.HomeScreen.18')} icon="live" action={tx('screens.HomeScreen.19')} onAction={onOpen} />
      <Card tone={live ? 'live' : 'default'}>
        <Scoreline home={l.home} away={l.away} homeScore={l.homeScore} awayScore={l.awayScore} />
        <div className="ip-score-status">{live ? <LiveBadge label={`LIVE · ${l.period}`} /> : <Tag>{l.period}</Tag>}</div>
        <ul className="ip-feed">
          {l.updates.slice(0, 3).map((u, i) => (
            <li key={i} className={u.mine ? 'is-mine' : ''}>
              <span className="ip-feed-min">{u.minute}</span>
              <Icon name={u.kind === 'goal' ? 'goal' : u.kind === 'card' ? 'card' : 'whistle'} size={18} />
              <span>{u.text}</span>
            </li>
          ))}
        </ul>
        {live && (
          <Button variant="secondary" block icon="goal" onClick={onOpen}>
            {tx('screens.HomeScreen.20')}{' '}{child.sport === 'כדורסל' ? tx('screens.HomeScreen.21') : tx('screens.HomeScreen.22')}
          </Button>
        )}
      </Card>
    </section>
  );
}

/* 4 — Weekly schedule */
function WeekCard({ child, onOpen }: { child: Child; onOpen: () => void }) {
  const firstWithEvent = child.week[0]?.day ?? 0;
  const [day, setDay] = useState(firstWithEvent);
  const items = child.week.filter((w) => w.day === day);
  return (
    <section>
      <SectionHeader title={tx('screens.HomeScreen.23', { v0: child.firstName })} icon="calendar" action={tx('screens.HomeScreen.24')} onAction={onOpen} />
      <Card>
        <div className="ip-day-strip" role="tablist" aria-label={tx('screens.HomeScreen.25')}>
          {weekDays.map((d, i) => {
            const kinds = [...new Set(child.week.filter((w) => w.day === i).map((w) => w.kind))];
            return (
              <button key={d.short} type="button" role="tab" aria-selected={day === i} className={`ip-day ${day === i ? 'is-selected' : ''}`} onClick={() => setDay(i)}>
                <span className="ip-day-name">{d.short}</span>
                <span className="ip-day-date">{d.date.split('.')[0]}</span>
                <span className="ip-day-dots">
                  {kinds.map((k) => (
                    <i key={k} className={`ip-ev-dot ip-ev-dot--${k}`} />
                  ))}
                </span>
              </button>
            );
          })}
        </div>
        <div className="ip-week-list">
          {items.length === 0 ? (
            <p className="ip-muted ip-week-empty">{tx('screens.HomeScreen.26')}</p>
          ) : (
            items.map((w) => (
              <div key={w.id} className={`ip-week-item ip-week-item--${w.kind}`}>
                <strong className="ip-week-time">{w.time}</strong>
                <span className="ip-week-text">
                  <span>{w.title}</span>
                  <span className="ip-muted">{w.place}</span>
                </span>
                <Tag tone={kindTone[w.kind]}>{kindLabel[w.kind]}</Tag>
              </div>
            ))
          )}
        </div>
        <div className="ip-legend">
          <span><i className="ip-ev-dot ip-ev-dot--match" />{tx('screens.HomeScreen.0')}</span>
          <span><i className="ip-ev-dot ip-ev-dot--team" />{tx('screens.HomeScreen.1')}</span>
          <span><i className="ip-ev-dot ip-ev-dot--private" />{tx('screens.HomeScreen.2')}</span>
        </div>
      </Card>
    </section>
  );
}

/* 5 — Carpool */
function CarpoolCard({ child, onOpen }: { child: Child; onOpen: () => void }) {
  const c = child.carpool;
  const status = {
    confirmed: { tone: 'lime' as const, label: tx('screens.HomeScreen.27') },
    'needs-driver': { tone: 'warning' as const, label: tx('screens.HomeScreen.28') },
    pending: { tone: 'blue' as const, label: tx('screens.HomeScreen.29') },
  }[c.status];
  return (
    <section>
      <SectionHeader title={tx('screens.HomeScreen.30')} icon="car" action={tx('screens.HomeScreen.31')} onAction={onOpen} />
      <Card>
        <div className="ip-carpool-head">
          <strong>{c.title}</strong>
          <Tag tone={status.tone}>{status.label}</Tag>
        </div>
        <MetaRow icon="user">{c.driver}</MetaRow>
        <MetaRow icon="clock">
          {tx('screens.HomeScreen.32')}{' '}{c.departure} · {c.from}
        </MetaRow>
        <div className="ip-seats" aria-label={tx('screens.HomeScreen.33', { v0: c.seats.taken, v1: c.seats.total })}>
          {Array.from({ length: c.seats.total }, (_, i) => (
            <span key={i} className={`ip-seat ${i < c.seats.taken ? 'is-taken' : ''}`}>
              {i < c.seats.taken ? c.passengers[i]?.[0] : ''}
            </span>
          ))}
          <span className="ip-muted">
            {c.seats.taken}/{c.seats.total}{' '}{tx('screens.HomeScreen.34')}
          </span>
        </div>
        {c.status === 'needs-driver' ? (
          <Button variant="primary" block icon="car">
            {tx('screens.HomeScreen.35')}
          </Button>
        ) : (
          <Button variant="secondary" block>
            {tx('screens.HomeScreen.36')}
          </Button>
        )}
      </Card>
    </section>
  );
}

/* 6 — Community */
function CommunityCard({ child, onOpen }: { child: Child; onOpen: () => void }) {
  return (
    <section>
      <SectionHeader title={tx('screens.HomeScreen.37', { v0: child.team })} icon="chat" action={tx('screens.HomeScreen.38')} onAction={onOpen} />
      <Card padded={false}>
        {child.community.map((p, i) => (
          <article key={p.id} className={`ip-post ${i > 0 ? 'ip-post--sep' : ''}`}>
            <div className="ip-post-head">
              <InitialsAvatar name={p.author} size={40} tone={p.role.includes('קופה') ? 'lime' : 'blue'} />
              <span>
                <strong>{p.author}</strong>
                <span className="ip-muted">
                  {p.role} · {p.time}
                </span>
              </span>
            </div>
            <p>{p.text}</p>
            <div className="ip-post-foot ip-muted">
              <span>👏 {p.reactions}</span>
              <span>{p.comments}{' '}{tx('screens.HomeScreen.39')}</span>
            </div>
          </article>
        ))}
      </Card>
    </section>
  );
}

/* 7 — Career snapshot */
function CareerSnapshot({ child, onOpen }: { child: Child; onOpen: () => void }) {
  const c = child.career;
  const isBasket = child.sport === 'כדורסל';
  return (
    <section>
      <SectionHeader title={tx('screens.HomeScreen.40')} icon="career" action={tx('screens.HomeScreen.41')} onAction={onOpen} />
      <Card>
        <div className="ip-stats">
          <StatTile value={c.appearances} label={tx('screens.HomeScreen.42')} />
          <StatTile value={c.goals} label={isBasket ? tx('screens.HomeScreen.43') : tx('screens.HomeScreen.44')} accent />
          <StatTile value={c.assists} label={isBasket ? tx('screens.HomeScreen.45') : tx('screens.HomeScreen.46')} />
        </div>
        <div className="ip-divider" />
        <div className="ip-progress-list">
          {c.attributes.slice(0, 2).map((a) => (
            <ProgressBar key={a.label} label={a.label} value={a.value} delta={a.delta} />
          ))}
        </div>
        <ListRow icon="star" iconTone="lime" title={c.highlights[0].title} subtitle={c.highlights[0].detail} onClick={onOpen} />
      </Card>
      <p className="ip-footnote">{tx('screens.HomeScreen.47')}{today.label}</p>
    </section>
  );
}
