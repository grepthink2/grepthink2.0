import React from 'react';
import { Link, type To } from 'react-router-dom';
import { Tag } from '@components/Tag/Tag';
import type { ShowcaseProject } from './showcase.config';

interface ShowcaseCardProps {
  project: ShowcaseProject;
  to: To;
}

/** One project in the grid: a single link around its image and text. Its state tells the page that Back returns to the list. */
const ShowcaseCard: React.FC<ShowcaseCardProps> = ({ project, to }) => {
  const { title, tagline, sponsor, sponsorLogo, course, term, thumbnail } = project;
  const meta = (sponsor ? [term] : [course, term]).filter(Boolean).join(' · ');
  return (
    <Link to={to} state={{ fromList: true }} className="showcase-card">
      <img className="showcase-card__image" src={thumbnail.src} alt={thumbnail.alt} loading="lazy" />
      <div className="showcase-card__body">
        {sponsor && sponsorLogo && (
          <img className="showcase-card__logo" src={sponsorLogo} alt={sponsor} loading="lazy" />
        )}
        <h2 className="showcase-card__title">{title}</h2>
        <p className="showcase-card__meta">
          {sponsor && !sponsorLogo && <Tag>{sponsor}</Tag>} <span>{meta}</span>
        </p>
        <p className="showcase-card__tagline">{tagline}</p>
      </div>
    </Link>
  );
};

export default ShowcaseCard;
