import React from 'react';
import { Link } from 'react-router-dom';
import HeroStack from './HeroStack';
import SectionLink from './SectionLink';
import { PINNED_QUERY } from './spotlights/Trio';
import { useInView } from '../hooks/useInView';
import { useHold } from '../scroll/useHold';
import { useMediaQuery } from '../scroll/useMediaQuery';
import { ANNOUNCEMENT, HERO_NOTE, SECTION_IDS, type Announcement } from '../landing.config';
import './arrival.scss';
import './Hero.scss';

interface HeroProps {
  /** Launch announcement shown in place of the eyebrow; null restores the eyebrow. */
  announcement?: Announcement | null;
}

/**
 * The page's first screen. Where Trio's stage can pin, the hero holds too: its section is a screen taller than what
 * is in it, which stays in place while the reader scrolls that screen, and halfway through its two cards swap.
 */
const Hero: React.FC<HeroProps> = ({ announcement = ANNOUNCEMENT }) => {
  const [ref, { seen }] = useInView<HTMLElement>();
  const held = useMediaQuery(PINNED_QUERY);
  const past = useHold(ref, held);
  return (
    <section
      id={SECTION_IDS.top}
      ref={ref}
      className={`hero${held ? ' hero--held' : ''}${seen ? ' is-seen' : ''}`}
      aria-labelledby="hero-title"
    >
      <div className="hero__frame">
        <div className="hero__content arrives">
          {announcement ? (
            <SectionLink
              sectionId={announcement.targetId}
              className="hero__announce"
              aria-label={`New: ${announcement.label}. Jump to the section`}
            >
              <span className="hero__announce-badge">New</span>
              {announcement.label}
              <span className="hero__announce-arrow" aria-hidden="true">
                →
              </span>
            </SectionLink>
          ) : (
            <span className="hero__eyebrow">For instructors and student teams</span>
          )}

          <h1 id="hero-title" className="hero__title">
            See <span className="hero__title-accent">every team&apos;s work</span>
          </h1>

          <p className="hero__subtitle">
            GrepThink puts each team&apos;s board, self-reviews, attendance and pull requests in one place, so course
            staff can see how every project is going.
          </p>

          <div className="hero__actions">
            <Link to="/instructorsignup" className="hero__cta">
              Start a class
            </Link>
            <Link to="/projects" className="hero__secondary">
              See the projects <span aria-hidden="true">→</span>
            </Link>
          </div>
          <p className="hero__note">{HERO_NOTE}</p>
        </div>

        <HeroStack held={held} past={past} />
      </div>
    </section>
  );
};

export default Hero;
