import { useState, type ReactNode } from 'react';
import { Alert } from '@components/Alert/Alert';
import { Card } from '@components/Card/Card';
import type { ApiFormStart } from '@/lib/api';
import type { Block, FormUse } from '../../model/types';
import { plural } from '../../model/words';
import { OutlinePaste } from './OutlinePaste';
import './forms.scss';

export interface StartChoice {
  from: 'template' | 'form' | 'outline' | 'blank';
  /** The template or the form it is copied from. */
  id?: string;
  /** An outline's blocks. */
  blocks?: Block[];
}

export interface StartProps {
  use: FormUse;
  starts: ApiFormStart[];
  onPick: (start: StartChoice, title: string) => void;
  /** The form is being made: nothing else can be picked. */
  busy?: boolean;
  /** Why it could not be made. */
  error?: string | null;
}

const UNTITLED = 'Untitled form';

function Entry({ title, onPick, children }: { title: string; onPick: () => void; children: ReactNode }) {
  return (
    <li>
      <Card
        bordered
        divided={false}
        className="fb-start__entry"
        titleAs="h3"
        title={title}
        onClick={onPick}
        subtitle={<span className="fb-start__about">{children}</span>}
      />
    </li>
  );
}

/** Where a form starts: a copy of a template, of one of the instructor's own forms, an outline, or nothing. */
export function Start({ use, starts, onPick, busy = false, error }: StartProps) {
  const [pasting, setPasting] = useState(false);
  const review = use === 'final_review';
  const pick = (choice: StartChoice, title: string) => {
    if (!busy) onPick(choice, title);
  };

  const entry = (s: ApiFormStart) => {
    if (s.from === 'blank') {
      return <Entry key={s.id} title={s.title} onPick={() => pick({ from: 'blank' }, UNTITLED)}>No sections, no questions.</Entry>;
    }
    const about = s.about?.trim().replace(/\.$/, '');
    return (
      <Entry
        key={s.id}
        title={s.class_label ? `${s.title || UNTITLED}, ${s.class_label}` : s.title || UNTITLED}
        onPick={() => pick({ from: s.from === 'own' ? 'form' : 'template', id: s.id }, s.title || UNTITLED)}
      >
        {about ? `${about}. ` : null}
        <strong>{plural(s.sections, 'section')}, {plural(s.questions, 'question')}.</strong>
        {s.section_names.length ? <span className="fb-start__names">{s.section_names.join(' · ')}</span> : null}
      </Entry>
    );
  };
  const group = (from: ApiFormStart['from'], label: string, more?: ReactNode) => {
    const found = starts.filter((s) => s.from === from);
    if (!found.length && !more) return null;
    return (
      <section aria-label={label}>
        <span className="fb-label">{label}</span>
        <ul>{found.map(entry)}{more}</ul>
      </section>
    );
  };

  return (
    <div className="fb-start" aria-busy={busy || undefined}>
      <header>
        <h2>{review ? 'Start the final review form' : 'Start a custom form'}</h2>
        <p>
          You get a copy to change as you like.{' '}
          {review
            ? 'Nobody else sees it until you publish. The five scores stay as they are: this is the worksheet under them.'
            : 'Students see it when the assignment opens.'}
        </p>
      </header>
      <Alert open={Boolean(error)} tone="error" title="The form could not be started">{error}</Alert>
      <span className="gt-visually-hidden" role="status">{busy ? 'Starting the form…' : ''}</span>
      {pasting ? (
        <OutlinePaste
          use={use}
          busy={busy}
          onBack={() => setPasting(false)}
          onDone={(blocks) => pick({ from: 'outline', blocks }, review ? 'Final review form' : UNTITLED)}
        />
      ) : (
        <>
          {group('grepthink', 'From GrepThink')}
          {group('own', 'Your earlier forms')}
          {group('blank', 'From nothing', (
            <Entry title="Paste an outline" onPick={() => setPasting(true)}>
              Headings become sections and lines become questions. You fix the rest.
            </Entry>
          ))}
        </>
      )}
    </div>
  );
}
