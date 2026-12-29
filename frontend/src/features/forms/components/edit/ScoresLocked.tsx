import { useState } from 'react';
import { ChevronDown, ChevronRight, Lock } from 'lucide-react';
import { Badge } from '@components/Badge/Badge';
import { IconButton } from '@components/IconButton/IconButton';
import { nameOf, isQuestion } from '../../model/blocks';
import { FIXED_SCORES } from '../../model/fixedScores';
import type { Person } from '../../model/types';
import { MemberTable } from '../read/MemberTable';

const TITLE = nameOf(FIXED_SCORES[0]);
const COLUMNS = FIXED_SCORES.filter(isQuestion);

/** The five scores: on every review form, and the same in each. Folded, since there is nothing to do here. */
export function ScoresLocked({ people }: { people: Person[] }) {
  const [open, setOpen] = useState(false);
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <section className="fb-section fb-scores" aria-label={`${TITLE}, the same in every class`}>
      <div className="fb-scores__head">
        <IconButton size="sm" ariaLabel={`${open ? 'Fold' : 'Unfold'} ${TITLE}`} tooltip={false} aria-expanded={open} onClick={() => setOpen(!open)}>
          <Chevron size={16} aria-hidden="true" />
        </IconButton>
        <div>
          <h3>{TITLE}</h3>
          <p className="fb-what">Product, Team, Scrum and Overall for each student. These stay as they are; your form is what follows.</p>
        </div>
        <Badge tone="neutral" size="sm" icon={<Lock size={12} aria-hidden="true" />}>Same in every class</Badge>
      </div>
      {open ? (
        <div className="fb-sheet" inert>
          {people.length ? <MemberTable columns={COLUMNS} people={people} /> : <p className="fb-what">A row for each student, once the class has a team.</p>}
        </div>
      ) : null}
    </section>
  );
}
