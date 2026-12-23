import React from 'react';
import { Link, type To } from 'react-router-dom';
import { Tag } from '@components/Tag/Tag';
import type { ShowcaseProject } from './showcase.config';
import './ShowcaseCard.scss';

interface ShowcaseCardProps {
  project: ShowcaseProject;
  to: To;
  /** Show the record's `highlight` under the tagline. @default false */
  showHighlight?: boolean;
  /** Tell the showcase the card was opened from its own list, so closing goes back. @default true */
  fromList?: boolean;
  /** The title's heading level: `h3` where the cards sit under a section's own `h2`. @default 'h2' */
  titleAs?: 'h2' | 'h3';
}

/** One project in a grid: a single link around its image and text. */
const ShowcaseCard: React.FC<ShowcaseCardProps> = ({
  project,
  to,
  showHighlight = false,
  fromList = true,
  titleAs: Title = 'h2',
}) => {
  const { title, tagline, sponsor, sponsorLogo, course, term, thumbnail, highlight } = project;
  const meta = (sponsor ? [term] : [course, term]).filter(Boolean).join(' · ');
  return (
    <Link to={to} state={fromList ? { fromList: true } : undefined} className="showcase-card">
      <img className="showcase-card__image" src={thumbnail.src} alt={thumbnail.alt} loading="lazy" />
      <div className="showcase-card__body">
        {sponsor && sponsorLogo && (
          <img className="showcase-card__logo" src={sponsorLogo} alt={sponsor} loading="lazy" />
        )}
        <Title className="showcase-card__title">{title}</Title>
        <p className="showcase-card__meta">
          {sponsor && !sponsorLogo && <Tag>{sponsor}</Tag>} <span>{meta}</span>
        </p>
        <p className="showcase-card__tagline">{tagline}</p>
        {showHighlight && highlight && <p className="showcase-card__highlight">{highlight}</p>}
      </div>
    </Link>
  );
};

export default ShowcaseCard;
