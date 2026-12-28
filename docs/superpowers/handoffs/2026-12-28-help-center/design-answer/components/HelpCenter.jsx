import React from 'react';
import { Badge, Card, Icon, Skeleton } from '@gt/kit';
import { GuideCard } from './GuideCard.jsx';
import { StartHere } from './StartHere.jsx';
import { GuidePlayer } from './GuidePlayer.jsx';

/** Cards while the reader's role is not known yet: the page's shape, and nobody's guides. */
function LoadingCards() {
  const card = (key, first) => (
    <li key={key} className={first ? 'gt-start-here__item' : undefined}>
      <Card bordered={!first}><Skeleton width="60%" height={first ? 22 : 16} /><div style={{ height: 10 }} /><Skeleton width="90%" height={13} /></Card>
    </li>
  );
  return (
    <div aria-busy="true" className="gt-help-center__loading" style={{ display: 'grid', gap: 32 }}>
      <span className="gt-visually-hidden" role="status">Loading guides</span>
      <ul className="gt-start-here__row" aria-hidden="true">{[0, 1, 2].map((i) => card(i, true))}</ul>
      <ul className="gt-guide-list__grid" aria-hidden="true">{[0, 1, 2, 3, 4, 5].map((i) => card(i, false))}</ul>
    </div>
  );
}

/**
 * HelpCenter — the page at /app/help-center, inside the app shell. It is given one role's guides and knows of no
 * others. `openId` and `step` come from the address; an id that is not in this set opens nothing.
 */
export function HelpCenter({ reader, set, guides, scenes, contact, openId, step = 0, onOpen, onStep, onClose, onGo, still = false }) {
  const list = (ids) => ids.map((id) => ({ id, ...guides[id] }));
  const mine = set ? [...set.start_here, ...set.more] : [];
  const asked = openId && mine.includes(openId) && guides[openId].steps ? { id: openId, ...guides[openId] } : null;
  // The drawer keeps the guide it showed while it leaves.
  const [held, setHeld] = React.useState(asked);
  if (asked && asked.id !== held?.id) setHeld(asked);
  const shown = asked || held;

  return (
    <div className="gt-help-center">
      <div className="gt-help-center__head">
        <h2 className="gt-help-center__title">What do you want to do?</h2>
        {reader ? <Badge category="members" icon={null}>{[reader.label, reader.class].filter(Boolean).join(' · ')}</Badge> : null}
      </div>
      {set ? (
        <>
          <StartHere guides={list(set.start_here)} onOpen={onOpen} />
          <section className="gt-guide-list" aria-labelledby="gt-more">
            <h3 className="gt-guide-list__title" id="gt-more">Everything else</h3>
            <ul className="gt-guide-list__grid">
              {list(set.more).map((g) => (
                <li key={g.id}><GuideCard guideId={g.id} title={g.title} outcome={g.outcome} icon={g.icon} onOpen={() => onOpen(g.id)} /></li>
              ))}
            </ul>
          </section>
        </>
      ) : <LoadingCards />}
      <p className="gt-help-center__foot" style={{ marginBottom: 0 }}>
        {contact.text}
        <a className="gt-help-center__contact" href={contact.href} target="_blank" rel="noopener noreferrer">
          {contact.link}<Icon name="ExternalLink" size={14} aria-hidden="true" /><span className="gt-visually-hidden"> (opens in a new tab)</span>
        </a>
      </p>
      {shown ? (
        <GuidePlayer key={shown.id} guide={shown} open={!!asked} step={step} onStep={onStep} onClose={onClose} onGo={() => onGo(shown)} scenes={scenes} still={still} />
      ) : null}
    </div>
  );
}
