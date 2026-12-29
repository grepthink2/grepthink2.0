import { ArrowRight } from 'lucide-react';
import { Badge } from '@components/Badge/Badge';
import { Card } from '@components/Card/Card';
import { ProgressBar } from '@components/ProgressBar/ProgressBar';
import './parts.scss';

/** The card's two links, as SprintProgressCard.tsx names them. */
const LINKS = ['Open board', 'Documents'] as const;

interface SprintCardProps {
  /** The link the step is about. */
  mark: (typeof LINKS)[number];
}

/** The project page's sprint card, as SprintProgressCard.tsx lays it out, without its counts. */
export function SprintCard({ mark }: SprintCardProps) {
  return (
    <Card>
      <div className="gt-scene-stack">
        <h4 className="gt-scene-heading">Sprint progress</h4>
        <div className="gt-scene-row">
          <span className="gt-scene-name">Sprint 2</span>
          <span className="gt-scene-muted gt-scene-wide">Jan 18 – Jan 31</span>
          <Badge status="sprint.active" size="sm" />
        </div>
        <ProgressBar inline decorative value={40} />
        <div className="gt-scene-muted">2 stories in the backlog</div>
        <div className="gt-scene-row" style={{ gap: 24 }}>
          {LINKS.map((link) => (
            // Blue links in the app: the kit's Button has no blue.
            <span
              key={link}
              className="gt-scene-row gt-scene-name"
              style={{ gap: 4, color: 'var(--gt-text-link)' }}
              data-spot={link === mark ? '' : undefined}
            >
              {link} <ArrowRight size={14} />
            </span>
          ))}
        </div>
      </div>
    </Card>
  );
}
