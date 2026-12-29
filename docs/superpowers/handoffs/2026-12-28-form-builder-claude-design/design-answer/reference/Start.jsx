import React from 'react';
import { Button, Card, Dropdown, Icon, Textarea } from '@gt/kit';
import { blankBlock, counts, data, nameOf, newId, plural, readOutline, startFrom } from './model.js';

const EXAMPLE = `Product
  - What did the team ship?
  - Does it hold up on a phone?
Code
  - How is it organized?
  - Is there one test per story?
Sponsor
  - What did the sponsor say?`;

function Outline({ use, onDone, onBack, filled }) {
  const [text, setText] = React.useState(filled ? EXAMPLE : '');
  const [as, setAs] = React.useState({});
  const lines = readOutline(text).map((l, i) => ({ ...l, as: as[i] || l.as }));
  const kept = lines.filter((l) => l.as !== 'leave');
  const c = { sections: kept.filter((l) => l.as === 'section').length, questions: kept.filter((l) => l.as !== 'section').length };
  const build = () => onDone(kept.map((l) => (l.as === 'section' ? { id: newId(), kind: 'section', title: l.text, intro_md: '' } : { ...blankBlock(l.as, null, use), question: l.text })));
  return (
    <div className="gt-fb-paste">
      <Textarea label="Your outline" rows={10} value={text} placeholder={EXAMPLE} helperText="Headings become sections. Bulleted, numbered or indented lines become questions." onChange={(e) => { setText(e.target.value); setAs({}); }} />
      <div>
        <span className="gt-fb-label">Reads as {lines.length ? `${plural(c.sections, 'section')}, ${plural(c.questions, 'question')}` : 'nothing yet'}</span>
        <ul>
          {lines.map((l, i) => (
            <li key={`${i}-${l.text}`} className={`gt-fb-paste--${l.as}`}>
              <span>{l.text}</span>
              <Dropdown compact label={`Read “${l.text}” as`} value={l.as} onChange={(v) => setAs({ ...as, [i]: v })} options={[{ value: 'section', label: 'Section' }, { value: 'long_answer', label: 'Long answer' }, { value: 'short_answer', label: 'Short answer' }, { value: 'leave', label: 'Leave out' }]} />
            </li>
          ))}
        </ul>
      </div>
      <div className="gt-fb-paste__foot"><Button variant="outline" onClick={onBack}>Back</Button><Button disabled={!kept.length} onClick={build}>Start with these</Button></div>
    </div>
  );
}

/** Where a form starts: a copy of a template, one of his own forms, an outline, or nothing. */
export function Start({ use, onPick, paste, filled }) {
  const [pasting, setPasting] = React.useState(!!paste);
  const all = data.templates[use];
  const entry = (t) => {
    const blocks = startFrom(t.id, use); const c = blocks.length ? counts(blocks) : t;
    const names = blocks.filter((b) => b.kind === 'section').map(nameOf);
    return (
      <li key={t.id}>
        <Card bordered divided={false} className="gt-fb-start__entry" titleAs="h3" title={t.class ? `${t.title}, ${t.class}` : t.title} onClick={() => onPick(t, blocks)}
          subtitle={<span className="gt-fb-start__about">{t.about ? <span>{t.id === 'tpl-worksheet' ? 'The Review TA’s worksheet, as it is today' : t.about}. </span> : null}{t.from === 'blank' ? 'No sections, no questions.' : <strong>{plural(c.sections, 'section')}, {plural(c.questions, 'question')}.</strong>}{names.length ? <span className="gt-fb-start__names">{names.join(' · ')}</span> : null}</span>} />
      </li>
    );
  };
  return (
    <div className="gt-fb-start">
      <header><h2>{use === 'final_review' ? 'Start the final review form' : 'Start a custom form'}</h2><p>You get a copy to change as you like. {use === 'final_review' ? 'Nobody else sees it until you publish. The five scores stay as they are: this is the worksheet under them.' : 'Students see it when the assignment opens.'}</p></header>
      {pasting ? <Outline use={use} filled={filled} onBack={() => setPasting(false)} onDone={(blocks) => onPick({ title: use === 'final_review' ? 'Final review form' : 'Untitled form', from: 'outline' }, blocks)} /> : (
        <>
          <section><span className="gt-fb-label">From GrepThink</span><ul>{all.filter((t) => t.from === 'grepthink').map(entry)}</ul></section>
          <section><span className="gt-fb-label">Your earlier forms</span><ul>{all.filter((t) => t.from === 'own').map(entry)}</ul></section>
          <section><span className="gt-fb-label">From nothing</span><ul>{all.filter((t) => t.from === 'blank').map(entry)}
            <li><Card bordered divided={false} className="gt-fb-start__entry" titleAs="h3" title="Paste an outline" onClick={() => setPasting(true)} subtitle={<span className="gt-fb-start__about">Headings become sections and lines become questions. You fix the rest.</span>} /></li></ul></section>
        </>
      )}
    </div>
  );
}
export { Icon };
