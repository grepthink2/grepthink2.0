import React from 'react';
import { Link } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';
import { useInView } from '../../hooks/useInView';
import type { BandBadge } from '../../landing.config';
import '../arrival.scss';
import './Spotlight.scss';

export interface SpotlightPoint {
  icon: LucideIcon;
  text: string;
}

export type SpotlightLayout = 'band' | 'caption';

interface SpotlightProps {
  id: string;
  /** Eyebrow text after the badge, e.g. "Observe". */
  label: string;
  badge: BandBadge;
  /** Heading up to the accented phrase. */
  title: string;
  /** Accented end of the heading. */
  accent: string;
  lead: string;
  points: SpotlightPoint[];
  /** Side the text sits on at desktop widths; the stage takes the other. */
  textSide: 'left' | 'right';
  tone?: 'plain' | 'tinted';
  /** `caption` is the text alone, for beside the stage that Trio pins. @default 'band' */
  layout?: SpotlightLayout;
  /** `preview` marks a feature that hasn't shipped. */
  stage?: 'live' | 'preview';
  aside?: { title: string; text: string };
  cta?: { label: string; to: string };
  /** The band's own class on the stage, for its phone canvas height (see Spotlight.scss). */
  stageClassName: string;
  /** The stage's cards. */
  children: React.ReactNode;
}

const BADGE_TEXT = { new: 'New', soon: 'Soon' } as const;

/** One feature band: copy on one side, a decorative stage of cards on the other. */
const Spotlight: React.FC<SpotlightProps> = ({
  id,
  label,
  badge,
  title,
  accent,
  lead,
  points,
  textSide,
  tone = 'plain',
  layout = 'band',
  stage = 'live',
  aside,
  cta,
  stageClassName,
  children,
}) => {
  const [ref, { seen }] = useInView<HTMLElement>();
  const headingId = `${id}-title`;
  const className = [
    'spotlight',
    `spotlight--text-${textSide}`,
    `spotlight--${tone}`,
    layout === 'caption' ? 'spotlight--caption' : '',
    seen ? 'is-seen' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <section id={id} ref={ref} className={className} aria-labelledby={headingId}>
      <div className="spotlight__inner">
        <div className="spotlight__text arrives">
          <p className={`spotlight__eyebrow${badge === 'soon' ? ' spotlight__eyebrow--soon' : ''}`}>
            {badge && <span className="spotlight__badge">{BADGE_TEXT[badge]}</span>}
            {label}
          </p>
          <h2 id={headingId} className="spotlight__title">
            {title} <span className="spotlight__accent">{accent}</span>
          </h2>
          <p className="spotlight__lead">{lead}</p>
          <ul className="spotlight__points">
            {points.map(({ icon: Icon, text }) => (
              <li key={text} className="spotlight__point">
                <span className="spotlight__point-icon" aria-hidden="true">
                  <Icon size={17} strokeWidth={2} />
                </span>
                {text}
              </li>
            ))}
          </ul>
          {aside && (
            <div className="spotlight__aside">
              <strong className="spotlight__aside-title">{aside.title}</strong>
              <p className="spotlight__aside-text">{aside.text}</p>
            </div>
          )}
          {cta && (
            <Link to={cta.to} className="spotlight__cta">
              {cta.label} <span aria-hidden="true">→</span>
            </Link>
          )}
        </div>
        {/* Decorative: hidden from assistive tech, and inert so the cards' buttons take no focus. */}
        {layout === 'band' && (
          <div
            className={`spotlight__stage spotlight__stage--${stage} ${stageClassName}`}
            aria-hidden="true"
            inert
          >
            {stage === 'live' && <span className="spotlight__sheet" />}
            {children}
          </div>
        )}
      </div>
    </section>
  );
};

export default Spotlight;
