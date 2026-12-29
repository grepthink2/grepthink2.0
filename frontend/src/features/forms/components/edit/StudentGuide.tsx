import { EyeOff } from 'lucide-react';
import { Button } from '@components/Button/Button';
import { Card } from '@components/Card/Card';
import { EmptyState } from '@components/EmptyState/EmptyState';
import type { Guide } from '../../model/types';
import { Md } from '../read/Md';
import './forms.scss';

export interface StudentGuideProps {
  /** Null while no question has a note for the team. */
  guide: Guide | null;
  /** "Show to students" is off, and this turns it on. */
  off?: () => void;
  /** Under the form's title: the reader's team. */
  teamLine?: string;
}

/** "How you'll be reviewed": what students read before their review. */
export function StudentGuide({ guide, off, teamLine }: StudentGuideProps) {
  if (off) {
    return (
      <Card>
        <EmptyState
          variant="card"
          icon={<EyeOff size={18} />}
          title="Students do not have this page"
          description="“Show to students” is off for the whole form."
          action={<Button size="sm" onClick={off}>Show to students</Button>}
        />
      </Card>
    );
  }
  if (!guide) return <Card><EmptyState variant="card" title="Nothing here yet" description="Your instructor has not written anything for your team." /></Card>;
  return (
    <Card>
      <div className="fb-guide">
        <header><h2>How you’ll be reviewed</h2><p>{guide.title}</p>{teamLine ? <p>{teamLine}</p> : null}</header>
        {guide.sections.map((s, i) => (
          <section key={`${i}-${s.title}`}>
            {s.title ? <h3>{s.title}</h3> : null}
            {s.items.map((item, at) => (
              <div key={`${at}-${item.question}`} className="fb-guide__item"><h4>{item.question}</h4><Md>{item.note_md}</Md></div>
            ))}
          </section>
        ))}
      </div>
    </Card>
  );
}
