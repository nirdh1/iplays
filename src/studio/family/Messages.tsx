import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { Empty, ErrorLine, Loading } from '../ui';
import { ago, familyMessages, type FamilyMessage } from '../data';
import { tx } from '../../i18n';

const waPhone = (p: string) => {
  const d = p.replace(/[^\d]/g, '');
  return d.startsWith('0') ? `972${d.slice(1)}` : d;
};

function MessageRow({ m, full }: { m: FamilyMessage; full?: boolean }) {
  return (
    <div className="st-row" style={{ alignItems: 'flex-start' }}>
      <span className="grow" style={{ display: 'grid', gap: 4, minWidth: 0 }}>
        <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          {m.kind === 'reminder' && <span className="st-tag gold">{tx('studio.family.Messages.0')}</span>}
          <span className="st-mut" style={{ fontSize: 13 }}>{m.business_name}{m.first_names ? tx('studio.family.Messages.1', { v0: m.first_names }) : ''} · {ago(m.created_at)}</span>
        </span>
        <span style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere', ...(full ? {} : { display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }) }}>{m.body}</span>
      </span>
      {full && m.coach_phone && (
        <a className="st-btn line" style={{ minHeight: 36, padding: '0 10px', whiteSpace: 'nowrap' }} href={`https://wa.me/${waPhone(m.coach_phone)}?text=${encodeURIComponent(tx('studio.family.Messages.2', { v0: m.body.slice(0, 60) }))}`}
          target="_blank" rel="noopener noreferrer" aria-label={tx('studio.family.Messages.3')}><Icon name="whatsapp" size={15} />{' '}{tx('studio.family.Messages.4')}</a>
      )}
    </div>
  );
}

/** Home card: the latest messages from the coach. Hidden when there are none. */
export function MessagesCard() {
  const [list, setList] = useState<FamilyMessage[] | null>(null);
  useEffect(() => {
    familyMessages().then(setList).catch(() => setList([]));
  }, []);
  if (!list || list.length === 0) return null;
  return (
    <section className="st-card">
      <h2 style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Icon name="chat" size={18} />{' '}{tx('studio.family.Messages.5')}</h2>
      {list.slice(0, 2).map((m) => <MessageRow key={m.id} m={m} />)}
      <a href="#studio/family/messages" style={{ fontSize: 14, fontWeight: 700, display: 'inline-block', marginTop: 6 }}>
        {list.length > 2 ? tx('studio.family.Messages.6', { v0: list.length }) : tx('studio.family.Messages.7')}
      </a>
    </section>
  );
}

/** All messages from the coaches, with a reply on WhatsApp. */
export function FamilyMessages() {
  const [list, setList] = useState<FamilyMessage[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    familyMessages().then(setList).catch(() => setError(tx('studio.family.Messages.8')));
  }, []);
  return (
    <section className="st-card">
      <ErrorLine text={error} />
      {!list && !error ? <Loading /> : list && list.length === 0 ? (
        <Empty>{tx('studio.family.Messages.9')}</Empty>
      ) : list?.map((m) => <MessageRow key={m.id} m={m} full />)}
    </section>
  );
}
