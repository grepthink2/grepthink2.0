import { useId } from 'react';
import type { Guide } from '../guideTypes';
import { GuideCard } from './GuideCard';

/**
 * The guides a new person in a role does first, as a numbered path: an ordered list, larger than the cards below and
 * joined by a short line. The numbers are an order, not progress.
 */
export function StartHere({ guides, onOpen }: { guides: Guide[]; onOpen: (guideId: string) => void }) {
  const id = useId();
  return (
    <section className="gt-start-here" aria-labelledby={id}>
      <h3 className="gt-guide-list__title" id={id}>Start here</h3>
      <ol className="gt-start-here__row">
        {guides.map((guide, i) => (
          <li key={guide.id} className="gt-start-here__item">
            <GuideCard guide={guide} number={i + 1} onOpen={onOpen} />
          </li>
        ))}
      </ol>
    </section>
  );
}
