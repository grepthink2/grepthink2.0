import {
  FINAL_REVIEW_SECTIONS, MEMBER_CONTRIBUTIONS_KEY,
} from '@features/app/pages/finalReviewTemplate';
import { FoldedCard } from './FoldedCard';

const textOf = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** What was written in the review notes the form took the place of, each under its label. */
function notesIn(content: Record<string, unknown>, members: { user_id: string; name: string | null }[]) {
  const about = (content[MEMBER_CONTRIBUTIONS_KEY] ?? {}) as Record<string, unknown>;
  return [
    ...FINAL_REVIEW_SECTIONS.flatMap((section) => [
      ...section.fields.map((f) => ({ key: f.key, label: f.label, text: textOf(content[f.key]) })),
      ...(section.memberContributions
        ? Object.keys(about).map((id) => ({
          key: id, label: `Contribution, ${members.find((m) => m.user_id === id)?.name ?? 'a former member'}`, text: textOf(about[id]),
        }))
        : []),
    ]),
  ].filter((note) => note.text);
}

/** Notes saved before the class had a review form, read-only. Nothing when there are none. */
export function EarlierNotes({ content, members, title = 'Earlier notes', subtitle = 'Written before this class had a review form' }: {
  title?: string;
  subtitle?: string;
  content: Record<string, unknown> | null | undefined;
  members: { user_id: string; name: string | null }[];
}) {
  const notes = notesIn(content ?? {}, members);
  if (!notes.length) return null;
  return (
    <FoldedCard title={title} subtitle={subtitle}>
      <dl className="fb-earlier">
        {notes.map((n) => <div key={n.key}><dt>{n.label}</dt><dd>{n.text}</dd></div>)}
      </dl>
    </FoldedCard>
  );
}
