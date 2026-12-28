import { useState } from 'react';
import type { PreviewMeta } from '@components/previewMeta';
import MarkdownField from './MarkdownField';

export const meta: PreviewMeta = { group: 'Primitives', height: 640, expects: '.gt-markdown-field' };

const MARKED =
  'What did **your team** ship, and *why* that first? Link the [release notes](https://example.edu/team-4/notes) or name the `tag`.';
const LIMIT = 110;

export default function MarkdownFieldPreview() {
  const [intro, setIntro] = useState('');
  const [question, setQuestion] = useState(MARKED);
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('Answer for the whole team. One of you writes it, and everyone reads it before the review starts.');
  return (
    <div className="ds-stack">
      <section className="ds-section">
        <p className="ds-caption">Empty</p>
        <MarkdownField label="Introduction" helperText="Your teams read this first." placeholder="What is this review for?" value={intro} onChange={setIntro} />
      </section>
      <section className="ds-section">
        <p className="ds-caption">All four marks, and how they read</p>
        <MarkdownField label="Question" value={question} onChange={setQuestion} />
      </section>
      <section className="ds-section">
        <p className="ds-caption">An error</p>
        <MarkdownField label="Section text" rows={1} value={title} onChange={setTitle} error={title.trim() ? undefined : 'Write a line, or remove this section.'} />
      </section>
      <section className="ds-section">
        <p className="ds-caption">Near the limit: the count shows past 80%</p>
        <MarkdownField label="Note" value={note} onChange={setNote} maxLength={LIMIT} />
      </section>
    </div>
  );
}
