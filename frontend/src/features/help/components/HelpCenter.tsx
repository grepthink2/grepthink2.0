import { useEffect, useId, useRef } from 'react';
import { ExternalLink } from 'lucide-react';
import { Badge } from '@components/Badge/Badge';
import { Card } from '@components/Card/Card';
import { Skeleton } from '@components/Skeleton/Skeleton';
import { useHeld } from '@components/hooks/usePresence';
import type { DrawnScene, Guide } from '../guideTypes';
import type { ListedGuides } from '../helpModel';
import { GuideCard } from './GuideCard';
import { GuidePlayer } from './GuidePlayer';
import { StartHere } from './StartHere';
import '../help.scss';

interface HelpCenterProps {
  /** Whose guides these are: "Student · CSE 115A". Left out while the role is not known. */
  reader?: string;
  /** One role's guides. Left out while the role is not known: skeleton cards show. */
  guides?: ListedGuides;
  scenes: Record<string, DrawnScene>;
  /** The guide that is open, one of `guides`, and its step from 0. */
  opened: { guide: Guide; step: number } | null;
  onOpen: (guideId: string) => void;
  onStep: (step: number) => void;
  onClose: () => void;
  onGo: (guide: Guide) => void;
}

/** The page's shape while the reader's role is not known yet, and nobody's guides. */
function LoadingCards() {
  const cards = (count: number, first: boolean) => Array.from({ length: count }, (_, i) => (
    <li key={i} className={first ? 'gt-start-here__item' : undefined}>
      <Card bordered={!first}>
        <Skeleton width="60%" height={first ? 22 : 16} style={{ marginBottom: 10 }} />
        <Skeleton width="90%" height={13} />
      </Card>
    </li>
  ));
  return (
    <div className="gt-help-center__loading" aria-busy="true">
      <span className="gt-visually-hidden" role="status">Loading guides</span>
      <ul className="gt-start-here__row" aria-hidden="true">{cards(3, true)}</ul>
      <ul className="gt-guide-list__grid" aria-hidden="true">{cards(6, false)}</ul>
    </div>
  );
}

/**
 * The Help Center, for one reader. It is given one role's guides and knows of no others. The header above it holds
 * the page's `h1`.
 */
export function HelpCenter({ reader, guides, scenes, opened, onOpen, onStep, onClose, onGo }: HelpCenterProps) {
  const moreId = useId();
  const root = useRef<HTMLDivElement>(null);
  // The drawer shows its guide, at its step, until it has left.
  const shown = useHeld(opened);

  // The Drawer gives focus back to the card that opened it. A guide opened from its address has no such card, nor has
  // one pressed in Safari, where a press does not focus a button: then focus goes to the guide's own card.
  const openId = opened?.guide.id;
  const wasOpen = useRef<string>(undefined);
  useEffect(() => {
    const left = wasOpen.current;
    wasOpen.current = openId;
    if (left === undefined || openId !== undefined) return;
    const active = document.activeElement;
    if (active && active !== document.body && !active.closest('.gt-guide-player')) return;
    root.current?.querySelector<HTMLElement>(`[data-guide="${left}"] button`)?.focus();
  }, [openId]);

  return (
    <div className="gt-help-center" ref={root}>
      <div className="gt-help-center__head">
        <h2 className="gt-help-center__title">What do you want to do?</h2>
        {reader && <Badge category="members" icon={null}>{reader}</Badge>}
      </div>
      {!guides && <LoadingCards />}
      {guides && guides.startHere.length > 0 && <StartHere guides={guides.startHere} onOpen={onOpen} />}
      {guides && guides.more.length > 0 && (
        <section aria-labelledby={moreId}>
          <h3 className="gt-guide-list__title" id={moreId}>Everything else</h3>
          <ul className="gt-guide-list__grid">
            {guides.more.map((guide) => (
              <li key={guide.id}><GuideCard guide={guide} onOpen={onOpen} /></li>
            ))}
          </ul>
        </section>
      )}
      <p className="gt-help-center__foot">
        Still stuck?
        <a className="gt-help-center__contact" href="/contact" target="_blank" rel="noopener noreferrer">
          Contact us<ExternalLink size={14} aria-hidden="true" />
          <span className="gt-visually-hidden"> (opens in a new tab)</span>
        </a>
      </p>
      {shown && (
        <GuidePlayer
          key={shown.guide.id}
          guide={shown.guide}
          step={shown.step}
          scenes={scenes}
          open={opened !== null}
          onStep={onStep}
          onClose={onClose}
          onGo={() => onGo(shown.guide)}
        />
      )}
    </div>
  );
}
