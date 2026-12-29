import { Card } from '@components/Card/Card';
import type { Guide } from '../guideTypes';
import { FALLBACK_ICON, GUIDE_ICONS } from '../guideIcons';

interface GuideCardProps {
  guide: Guide;
  /** Its place in the Start here row, which makes it the larger card and takes the icon's place. */
  number?: number;
  onOpen: (guideId: string) => void;
}

/**
 * One guide in the page's list: the task, and what the reader will have at the end. The whole card is one button.
 * `data-guide` is how HelpCenter finds the card to give focus back to.
 */
export function GuideCard({ guide, number, onOpen }: GuideCardProps) {
  const first = number !== undefined;
  const Icon = GUIDE_ICONS[guide.icon] ?? FALLBACK_ICON;
  return (
    <Card
      className={`gt-guide-card${first ? ' gt-guide-card--first' : ''}`}
      data-guide={guide.id}
      bordered={!first}
      padded={false}
      divided={false}
      titleAs="h4"
      onClick={() => onOpen(guide.id)}
      title={(
        <span className="gt-guide-card__title">
          {first ? (
            <>
              <span className="gt-visually-hidden">Step {number}: </span>
              <span className="gt-guide-card__number" aria-hidden="true">{number}</span>
            </>
          ) : (
            <span className="gt-guide-card__icon"><Icon size={18} aria-hidden="true" /></span>
          )}
          <span className="gt-guide-card__name">{guide.title}</span>
        </span>
      )}
      subtitle={<span className="gt-guide-card__outcome">{guide.outcome}</span>}
    />
  );
}
