import type { CSSProperties, Ref } from 'react';
import SectionLink from './SectionLink';
import SlugMark from './SlugMark';
import './Rail.scss';

interface RailProps {
  /** The rail itself, for useSectionScroll to write the reader's progress on. */
  ref?: Ref<HTMLElement>;
  /** The page's sections, top to bottom. */
  sections: readonly { id: string; label: string }[];
  /** Where each section's mark sits, 0 to 1. Empty until the page is measured: the marks are then even. */
  marks: readonly number[];
  /** The index of the section the reader is in. */
  current: number;
}

/**
 * How far down the landing page the reader is: a line at the right with a mark per section, the trail behind them,
 * and the slug at its end. Each mark is a link to its section. Wide windows only (Rail.scss).
 */
export default function Rail({ ref, sections, marks, current }: RailProps) {
  return (
    <nav ref={ref} className="landing-rail" aria-label="On this page">
      <span className="landing-rail__line" />
      <span className="landing-rail__fill" />
      {sections.map(({ id, label }, index) => (
        <SectionLink
          key={id}
          sectionId={id}
          className="landing-rail__mark"
          style={{ '--at': marks[index] ?? index / (sections.length - 1) } as CSSProperties}
          data-passed={index <= current || undefined}
          aria-current={index === current ? 'location' : undefined}
        >
          <span className="landing-rail__label">{label}</span>
        </SectionLink>
      ))}
      <span className="landing-rail__slug" aria-hidden="true">
        <SlugMark />
      </span>
    </nav>
  );
}
