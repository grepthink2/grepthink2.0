import type { ReactNode } from 'react';
import { CircleAlert, Pencil } from 'lucide-react';
import { Button } from '@components/Button/Button';
import { isQuestion, nameOf, type Group } from '../../model/blocks';
import type { Change } from '../../model/types';
import { plural } from '../../model/words';

export interface SectionsOutlineProps {
  groups: Group[];
  /** The id of the Section in view. */
  current: string | null;
  onJump: (id: string) => void;
  /** Messages by block id. */
  errors: Record<string, string>;
  changes: Change[];
  /** The Section the open block is in. */
  openOwner: string | null;
}

/** The form's Sections: which one is in view, and which hold an error, an edit or the open block. */
export function SectionsOutline({ groups, current, onJump, errors, changes, openOwner }: SectionsOutlineProps) {
  const edited = new Set(changes.map((c) => c.id));
  return (
    <ol className="fb-outline">
      {groups.map(({ section, items }) => {
        if (!section) return null;
        const all = [section, ...items];
        const wrong = all.filter((b) => errors[b.id]).length;
        const questions = items.filter(isQuestion).length;
        let mark: ReactNode = <span className="fb-what">{questions}{' '}<span className="gt-visually-hidden">{questions === 1 ? 'question' : 'questions'}</span></span>;
        if (wrong) {
          mark = <span className="fb-mark fb-mark--error"><CircleAlert size={14} aria-hidden="true" /><span className="gt-visually-hidden">{plural(wrong, 'block')} to fix</span></span>;
        } else if (openOwner === section.id) {
          mark = <span className="fb-mark"><Pencil size={14} aria-hidden="true" /><span className="gt-visually-hidden">a block here is open</span></span>;
        } else if (all.some((b) => edited.has(b.id))) {
          mark = <span className="fb-what">edited</span>;
        }
        const here = current === section.id;
        return (
          <li key={section.id} className={here ? 'fb-outline__here' : undefined}>
            <Button size="sm" variant="ghost" fullWidth aria-current={here ? 'true' : undefined} onClick={() => onJump(section.id)}>
              <span className="fb-outline__row"><span className="fb-outline__name">{nameOf(section)}</span>{' '}{mark}</span>
            </Button>
          </li>
        );
      })}
    </ol>
  );
}
