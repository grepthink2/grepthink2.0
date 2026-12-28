import React from 'react';
import { GuideCard } from './GuideCard.jsx';

/**
 * StartHere — the three guides a new person in a role does first, in order: numbered, larger than the cards below,
 * and joined by a short line so that they read as one path. An ordered list. Nothing is ever ticked.
 */
export function StartHere({ guides, onOpen, title = 'Start here' }) {
  const id = React.useId();
  return (
    <section className="gt-start-here" aria-labelledby={id}>
      <h3 className="gt-guide-list__title" id={id}>{title}</h3>
      <ol className="gt-start-here__row">
        {guides.map((g, i) => (
          <li key={g.id} className="gt-start-here__item">
            <GuideCard guideId={g.id} title={g.title} outcome={g.outcome} icon={g.icon} number={i + 1} onOpen={() => onOpen(g.id)} />
          </li>
        ))}
      </ol>
    </section>
  );
}
