import React from 'react';
import { Link } from 'react-router-dom';
import HeroBoard from './HeroBoard';
import SectionLink from './SectionLink';
import { useInView } from '../hooks/useInView';
import { ANNOUNCEMENT, HERO_NOTE, SECTION_IDS, type Announcement } from '../landing.config';
import './arrival.scss';
import './Hero.scss';

interface HeroProps {
  /** Launch announcement shown in place of the eyebrow; null restores the eyebrow. */
  announcement?: Announcement | null;
}

const Hero: React.FC<HeroProps> = ({ announcement = ANNOUNCEMENT }) => {
  const [ref, { seen }] = useInView<HTMLElement>();
  return (
    <section
      id={SECTION_IDS.top}
      ref={ref}
      className={`hero${seen ? ' is-seen' : ''}`}
      aria-labelledby="hero-title"
    >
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

      <HeroBoard />
    </section>
  );
};

export default Hero;
