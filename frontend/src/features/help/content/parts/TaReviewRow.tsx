import type { ReactNode } from 'react';
import { ChevronRight, Clock } from 'lucide-react';
import { Avatar } from '@components/Avatar/Avatar';
import { Button } from '@components/Button/Button';
import { Card } from '@components/Card/Card';
import { sample } from '../sample';
import './parts.scss';

interface TaReviewRowProps {
  team: string;
  /** The seat in the picture: whose it is, or what stands in it. */
  seat: 'Meeting TA' | 'Review TA';
  children?: ReactNode;
  /** The step is about the row's Review button. */
  markReview?: boolean;
}

/** One team on Final Reviews as a TA sees it, laid out as FinalReviews.tsx does where the page is narrow. */
export function TaReviewRow({ team, seat, children, markReview = false }: TaReviewRowProps) {
  return (
    <Card>
      <div className="gt-scene-stack">
        <div className="gt-scene-two">
          <div>
            <div className="gt-scene-caps">Time</div>
            <div className="gt-scene-row" style={{ gap: 6 }}><Clock size={15} /><span className="gt-scene-name">1:00 PM</span></div>
          </div>
          <div>
            <div className="gt-scene-caps">Team</div>
            <div className="gt-scene-name">{team}</div>
          </div>
        </div>
        <div>
          <div className="gt-scene-caps" style={{ marginBottom: 4 }}>{seat}</div>
          <div className="gt-scene-row gt-scene-row--wrap">{children}</div>
        </div>
        <Button size="sm" variant="outline" fullWidth data-spot={markReview ? '' : undefined} iconRight={<ChevronRight size={15} />}>
          Review
        </Button>
      </div>
    </Card>
  );
}

/** The reader in a seat: "Priya Raman (you)". */
export function You() {
  return (
    <>
      <Avatar name={sample.ta} size="xs" decorative />
      <span className="gt-scene-name">{sample.ta} (you)</span>
    </>
  );
}
