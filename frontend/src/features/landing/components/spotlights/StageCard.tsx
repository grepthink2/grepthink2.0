import React from 'react';
import { staggerStep } from '../../scroll/stagger';
// Here as well as in Spotlight, so the shared rules always load before a scene's own, which override them.
import './Spotlight.scss';

interface StageCardProps {
  /** Classes that place, size and tilt the card; each stage's stylesheet defines them. */
  className: string;
  /** Its turn to arrive, counted from 0. */
  order: number;
  children: React.ReactNode;
}

/** One card on a spotlight stage. */
const StageCard: React.FC<StageCardProps> = ({ className, order, children }) => (
  <div
    className={`stage-card ${className}`}
    style={{ '--reveal-step': staggerStep(order) } as React.CSSProperties}
  >
    {children}
  </div>
);

export default StageCard;
