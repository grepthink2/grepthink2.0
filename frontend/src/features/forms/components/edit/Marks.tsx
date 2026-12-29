import { Badge } from '@components/Badge/Badge';
import { touches } from '../../model/changes';
import type { Change } from '../../model/types';
import { plural } from '../../model/words';
import { FieldError } from '../read/FieldError';

/** Whose answers are counted: a review form's teams, or an assignment's students. */
export type Unit = 'team' | 'student';

export interface MarksProps {
  error?: string;
  change?: Change;
  /** How many answered the block. */
  answers?: number;
  unit: Unit;
}

/** What a block at rest wears: an error, else what is new, else how many answered it. */
export function Marks({ error, change, answers = 0, unit }: MarksProps) {
  if (error) return <FieldError>{error}</FieldError>;
  if (change && touches(change)) return <Badge tone="warning" size="sm">{plural(change.teams, unit)} answered {change.line}</Badge>;
  const answered = answers ? <span className="fb-mark">{plural(answers, unit)} answered</span> : null;
  if (!change) return answered;
  return (
    <>
      {answered}
      <Badge tone="info" size="sm">{change.change === 'added' ? 'New' : change.change === 'reworded' ? 'Reworded' : 'Changed'}</Badge>
    </>
  );
}
