import { useRef, type ReactNode } from 'react';
import { ChevronRight, TriangleAlert } from 'lucide-react';
import { Badge } from '@/components/Badge/Badge';
import { Fold } from '@/components/Fold/Fold';
import type { ApiAssignment } from '@/lib/api';
import { lateCount, sharedCount, type TsrPart } from './model';
import { dayOf, missingNames } from './words';
import './TextMark.scss';
import './TsrSection.scss';

interface TsrSectionProps {
  tsr: ApiAssignment;
  part: TsrPart;
  /** It hasn't opened: the header says when it does, in place of who submitted. */
  unopened?: boolean;
  open: boolean;
  /** Opens or closes it from its header; without it the section is always open. */
  onToggle?: () => void;
  children: ReactNode;
}

/** One TSR of a team: a header that sums it up, which sticks to the top while the TSR is open. */
export function TsrSection({ tsr, part, unopened = false, open, onToggle, children }: TsrSectionProps) {
  const root = useRef<HTMLElement>(null);
  const due = part.submitted + part.missing.length;
  const late = lateCount(part, tsr.due_at);
  const shared = sharedCount(part);
  const summary = (
    <>
      {onToggle && <ChevronRight size={16} className="tsr-section__chevron" aria-hidden="true" />}
      <span className="tsr-section__name">{tsr.Title}</span>
      {unopened && <>{' '}<span>Opens {dayOf(tsr.open_date)}</span></>}
      {' '}<span>Due {dayOf(tsr.close_date)}</span>
      {due > 0 && !unopened && <>{' '}<span>{part.submitted} of {due} submitted</span></>}
      {late > 0 && <>{' '}<Badge status="tsr.late" size="sm">{late} late</Badge></>}
      {part.submitted > 0 && part.missing.length > 0 && <>{' '}<span>Missing: {missingNames(part.missing)}</span></>}
      {shared > 0 && (
        <>
          {' '}
          <span className="tsr-mark tsr-section__shared">
            <TriangleAlert size={13} aria-hidden="true" />
            {shared} shared {shared === 1 ? 'answer' : 'answers'}
          </span>
        </>
      )}
    </>
  );
  const toggle = () => {
    onToggle!();
    // Closed from a header stuck to the top, the section folds up far above. Its top goes where the header is stuck, in
    // the frame that starts the fold, so the header stays where it was pressed.
    const section = root.current!;
    const stuckAt = Number.parseFloat(getComputedStyle(section).scrollMarginTop) || 0;
    if (open && section.getBoundingClientRect().top < stuckAt) section.scrollIntoView({ block: 'start' });
  };
  return (
    <section ref={root} className={`tsr-section${open ? ' tsr-section--open' : ''}`}>
      <h3 className="tsr-section__head">
        {onToggle ? (
          <button type="button" className="tsr-section__line" aria-expanded={open} onClick={toggle}>{summary}</button>
        ) : (
          <span className="tsr-section__line">{summary}</span>
        )}
      </h3>
      <Fold open={open}>
        <div className="tsr-section__body">{children}</div>
      </Fold>
    </section>
  );
}
