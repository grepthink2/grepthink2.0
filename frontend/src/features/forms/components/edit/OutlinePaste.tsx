import { useState } from 'react';
import { Alert } from '@components/Alert/Alert';
import { Button } from '@components/Button/Button';
import { Dropdown } from '@components/Dropdown/Dropdown';
import { Textarea } from '@components/Textarea/Textarea';
import { blankBlock } from '../../model/blocks';
import { LIMITS } from '../../model/limits';
import { readOutline } from '../../model/outline';
import type { Block, FormUse } from '../../model/types';
import { plural } from '../../model/words';

type Reading = 'section' | 'long_answer' | 'short_answer' | 'leave';

const READINGS: { value: Reading; label: string }[] = [
  { value: 'section', label: 'Section' },
  { value: 'long_answer', label: 'Long answer' },
  { value: 'short_answer', label: 'Short answer' },
  { value: 'leave', label: 'Leave out' },
];

const EXAMPLE = `Product
  - What did the team ship?
  - Does it hold up on a phone?
Code
  - How is it organized?
  - Is there one test per story?
Sponsor
  - What did the sponsor say?`;

function blockOf(line: { as: Reading; text: string }, use: FormUse): Block {
  if (line.as === 'section') return { ...blankBlock('section', undefined, use), title: line.text } as Block;
  return { ...blankBlock(line.as === 'short_answer' ? 'short_answer' : 'long_answer', undefined, use), question: line.text } as Block;
}

export interface OutlinePasteProps {
  use: FormUse;
  busy?: boolean;
  onBack: () => void;
  onDone: (blocks: Block[]) => void;
}

/** Pasted text read as Sections and questions. Each line's reading can be changed before the form starts. */
export function OutlinePaste({ use, busy = false, onBack, onDone }: OutlinePasteProps) {
  const [text, setText] = useState('');
  // By the line's place, so that the same words twice are two lines.
  const [chosen, setChosen] = useState<Record<number, Reading>>({});
  const lines = readOutline(text).map((l, i) => ({ text: l.text, as: chosen[i] ?? (l.as as Reading) }));
  const kept = lines.filter((l) => l.as !== 'leave');
  const sections = kept.filter((l) => l.as === 'section').length;
  const long = kept.filter((l) => l.text.length > LIMITS.question).length;
  const wrong = kept.length > LIMITS.blocks
    ? `A form can have ${LIMITS.blocks} blocks, and this has ${kept.length}. Leave some out.`
    : long ? `${plural(long, 'line')} of more than ${LIMITS.question} characters. Shorten ${long === 1 ? 'it' : 'them'} or leave ${long === 1 ? 'it' : 'them'} out.` : '';

  return (
    <div className="fb-paste">
      <Textarea
        label="Your outline"
        rows={10}
        value={text}
        placeholder={EXAMPLE}
        helperText="Headings become sections. Bulleted, numbered or indented lines become questions."
        onChange={(e) => {
          setText(e.target.value);
          setChosen({});
        }}
      />
      <div className="fb-paste__reads">
        <p className="fb-label" role="status">
          Reads as {lines.length ? `${plural(sections, 'section')}, ${plural(kept.length - sections, 'question')}` : 'nothing yet'}
        </p>
        <ul>
          {lines.map((l, i) => (
            <li key={`${i}-${l.text}`} className={`fb-paste__line fb-paste__line--${l.as}`}>
              <span>{l.text}</span>
              <Dropdown compact label={`Read “${l.text}” as`} value={l.as} options={READINGS} onChange={(as) => setChosen({ ...chosen, [i]: as })} />
            </li>
          ))}
        </ul>
      </div>
      <Alert className="fb-paste__wrong" open={Boolean(wrong)} tone="warning">{wrong}</Alert>
      <div className="fb-paste__foot">
        <Button variant="outline" onClick={onBack}>Back</Button>
        <Button disabled={!kept.length || Boolean(wrong)} loading={busy} onClick={() => onDone(kept.map((l) => blockOf(l, use)))}>Start with these</Button>
      </div>
    </div>
  );
}
