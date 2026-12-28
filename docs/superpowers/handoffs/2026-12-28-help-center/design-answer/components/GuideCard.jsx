import React from 'react';
import { Card, Icon } from '@gt/kit';

/**
 * GuideCard — one guide in the page's list: what you can do, and what you will have at the end. The whole card is
 * one button (the kit's Card with `onClick`). With a `number` it is one of the Start here row; without, it is one of
 * the quieter cards below, with the guide's icon.
 */
export function GuideCard({ title, outcome, icon, number, onOpen, guideId }) {
  const first = number != null;
  return (
    <Card
      className={`gt-guide-card${first ? ' gt-guide-card--first' : ''}`}
      data-guide={guideId}
      bordered={!first}
      padded={false}
      titleAs="h4"
      onClick={onOpen}
      title={(
        <span className="gt-guide-card__title">
          {first
            ? <span className="gt-guide-card__number"><span className="gt-visually-hidden">Step </span>{number}<span className="gt-visually-hidden">: </span></span>
            : <span className="gt-guide-card__icon"><Icon name={icon} size={18} aria-hidden="true" /></span>}
          <span className="gt-guide-card__name">{title}</span>
        </span>
      )}
      subtitle={<span className="gt-guide-card__outcome">{outcome}</span>}
    />
  );
}
