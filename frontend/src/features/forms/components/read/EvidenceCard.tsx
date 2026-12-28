import { ExternalLink } from 'lucide-react';
import { Avatar } from '@components/Avatar/Avatar';
import { Badge } from '@components/Badge/Badge';
import { Button } from '@components/Button/Button';
import { Skeleton } from '@components/Skeleton/Skeleton';
import { SOURCE_ICON } from '../../model/labels';
import type { AttendanceEvidence, BurnupEvidence, EvidenceData, EvidenceSource, Person } from '../../model/types';
import { evidenceLine, evidenceName } from './evidenceWords';
import './read.scss';

export interface EvidenceLink {
  to: string;
  label: string;
}

export interface EvidenceCardProps {
  source: EvidenceSource;
  /** Undefined while nothing has been asked for: the card has its name alone. */
  data: EvidenceData | 'loading' | undefined;
  teamName: string;
  /** Names the members in the attendance card, whose data holds their ids. */
  people?: Person[];
  /** Where the card's button goes, once there is something to open. */
  link?: EvidenceLink;
}

/** The sprint's scope (dashed) and what was done by each day. The card's line says the same in words. */
function BurnupLine({ days }: { days: BurnupEvidence['days'] }) {
  if (days.length < 2) return null;
  const top = Math.max(1, ...days.flatMap((d) => [d.scope, d.completed]));
  const line = (values: number[]) =>
    `M${values.map((v, i) => `${(i / (values.length - 1)) * 200} ${48 - (v / top) * 44}`).join('L')}`;
  return (
    <svg className="fb-burnup" viewBox="0 0 200 50" preserveAspectRatio="none" aria-hidden="true">
      <path className="fb-burnup__scope" d={line(days.map((d) => d.scope))} />
      <path className="fb-burnup__done" d={line(days.map((d) => d.completed))} />
    </svg>
  );
}

/** Someone who came late was there. */
function Attended({ data, people }: { data: AttendanceEvidence; people: Person[] }) {
  const rows = people.flatMap((person) => {
    const row = data.by_member.find((m) => m.user_id === person.user_id);
    return row ? [{ ...person, came: row.present + row.late }] : [];
  });
  if (!rows.length) return null;
  return (
    <ul className="fb-evidence__people">
      {rows.map((m) => (
        <li key={m.user_id}>
          <Avatar name={m.name} size="xs" decorative />
          {m.name} <strong>{m.came} of {data.meetings}</strong>
        </li>
      ))}
    </ul>
  );
}

/** What GrepThink already holds about a team, beside the question it helps answer. */
export function EvidenceCard({ source, data, teamName, people = [], link }: EvidenceCardProps) {
  const Icon = SOURCE_ICON[source];
  const loading = data === 'loading';
  const known = loading ? undefined : data;
  const held = known && known.state !== 'none' && known.state !== 'withheld' ? known : undefined;
  return (
    <div className="fb-evidence" aria-busy={loading || undefined}>
      <span className="fb-evidence__icon"><Icon size={18} aria-hidden="true" /></span>
      <div className="fb-evidence__what">
        <div className="fb-evidence__head">
          <span className="fb-evidence__name">{evidenceName(source, teamName)}</span>
          {held?.state === 'final' ? <Badge status="document.final" size="sm">Finalized</Badge> : null}
          {held?.state === 'draft' ? <Badge status="document.draft" size="sm" /> : null}
        </div>
        {loading ? <Skeleton width="55%" height={13} /> : null}
        {known ? <div className="fb-evidence__line">{evidenceLine(source, known)}</div> : null}
        {held && 'days' in held ? <BurnupLine days={held.days} /> : null}
        {held && 'by_member' in held ? <Attended data={held} people={people} /> : null}
        {held && 'repos' in held ? (
          <div className="fb-evidence__line">{held.repos.map((r) => r.repo_url.replace(/^https?:\/\//, '')).join(', ')}</div>
        ) : null}
      </div>
      {held && link ? (
        // A new tab, so that a form half filled in stays as it is.
        <Button to={link.to} target="_blank" rel="noreferrer" size="sm" variant="outline" iconRight={<ExternalLink size={14} aria-hidden="true" />}>
          {link.label}
        </Button>
      ) : null}
    </div>
  );
}
