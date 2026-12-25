/** The Raw responses view of one team's TSR: a row per answer, as it was submitted. */
import { useMemo } from 'react';
import { Shield } from 'lucide-react';
import { Badge } from '@/components/Badge/Badge';
import type { ApiAssignmentTsrEntry } from '@/lib/api';
import StatTooltip from '@features/app/components/Project/Assign/StatTooltip';
import { tsrLateStatus } from '../tsrLateStatus';
import { kindOf, labelsOf, type Kind, type PartChecks, type Question, type Side, type TsrEntry, type TsrPart } from './model';
import { fullNames, matchNote, nothingFor, shortNames } from './words';
import './RawResponses.scss';
import './TextMark.scss';

interface MemberNameProps {
  name: string;
  isScrumMaster: boolean;
  /** The row's late mark, in the one cell that stands for the submission. */
  lateStatus?: ReturnType<typeof tsrLateStatus>;
}

function MemberName({ name, isScrumMaster, lateStatus }: MemberNameProps) {
  return (
    <span className="tsr-view__name-cell">
      <span>{name}</span>
      {isScrumMaster && (
        <StatTooltip label="Scrum Master">
          <Shield size={14} className="tsr-view__sm-badge" role="img" aria-label="Scrum Master" />
        </StatTooltip>
      )}
      {lateStatus && <Badge status={lateStatus} size="sm" />}
    </span>
  );
}

function ScrumMasterResponses({ row }: { row: ApiAssignmentTsrEntry }) {
  const sections = [
    { label: 'Stories and Tickets Worked On', value: row.scrum_master_tickets },
    { label: 'Performance Assessment & Evidence', value: row.scrum_master_assessment },
    { label: 'Notes/Comments', value: row.scrum_master_notes },
  ].filter((section) => section.value?.trim());
  if (sections.length === 0) return <>—</>;
  return (
    <div className="tsr-view__sm-responses">
      {sections.map((section) => (
        <div className="tsr-view__sm-response" key={section.label}>
          <span className="tsr-view__sm-response-label">{section.label}</span>
          <span>{section.value}</span>
        </div>
      ))}
    </div>
  );
}

interface RawResponsesProps {
  part: TsrPart;
  dueAt: string | null | undefined;
  /** One person, or none for everybody's answers. */
  member: { id: string; name: string } | undefined;
  /** With a member: what was said about them, or what they said. */
  side: Side;
  /** The filter; empty shows everything, and no notes: raw stays raw. */
  show: readonly Kind[];
  checks: PartChecks | undefined;
}

export function RawResponses({ part, dueAt, member, side, show, checks }: RawResponsesProps) {
  const { people, entries, scrumMasterId } = part;
  const names = useMemo(() => fullNames(people), [people]);
  const shorts = useMemo(() => shortNames(people), [people]);
  const labels = {
    went_well: labelsOf(part, 'went_well', checks?.went_well),
    to_improve: labelsOf(part, 'to_improve', checks?.to_improve),
  };
  const matches = (e: TsrEntry, question: Question) => show.includes(kindOf(labels[question].get(e.id)!));
  const nameOf = (id: string) => names.get(id)!;

  const theirs = member ? entries.filter((e) => e[side] === member.id) : entries;
  const rows = theirs
    .filter((e) => show.length === 0 || matches(e, 'went_well') || matches(e, 'to_improve'))
    .sort((a, b) => nameOf(a.from).localeCompare(nameOf(b.from)) || nameOf(a.about).localeCompare(nameOf(b.about)));

  if (rows.length === 0) {
    const why =
      entries.length === 0 ? 'No submissions for this team yet.'
      : theirs.length === 0 ? `Nothing ${side} ${member!.name} in this TSR.`
      : member ? 'Nothing matches in this TSR.'
      : nothingFor(show);
    return <p className="tsr-view__empty">{why}</p>;
  }

  // A member's view has one name cell. It stands for the row, which is the evaluator's submission.
  const columns: Side[] = !member ? ['from', 'about'] : [side === 'about' ? 'from' : 'about'];
  const answer = (e: TsrEntry, question: Question) => {
    const note = matches(e, question) ? matchNote(e, part, labels[question], shorts) : null;
    return (
      <td>
        {e[question] || '—'}
        {note && <span className="tsr-mark tsr-mark--below">{note}</span>}
      </td>
    );
  };

  return (
    <div className="tsr-view__table-card">
      <table className={`tsr-view__table${member ? '' : ' tsr-view__table--overview'}`}>
        <thead>
          <tr>
            {columns.map((column) => <th key={column}>{column === 'from' ? 'From' : 'About'}</th>)}
            <th>Contribution</th>
            <th>Went well</th>
            <th>To improve</th>
            <th>Scrum Master Responses</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((e) => (
            <tr key={e.id}>
              {columns.map((column, i) => (
                <td key={column} className="tsr-view__td-name">
                  <MemberName
                    name={nameOf(e[column])}
                    isScrumMaster={e[column] === scrumMasterId}
                    lateStatus={i === 0 ? tsrLateStatus(e.row, dueAt) : null}
                  />
                </td>
              ))}
              <td className="tsr-view__td-pct">{e.percent}%</td>
              {answer(e, 'went_well')}
              {answer(e, 'to_improve')}
              <td><ScrumMasterResponses row={e.row} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
