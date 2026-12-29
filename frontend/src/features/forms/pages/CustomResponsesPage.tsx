import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Inbox } from 'lucide-react';
import { Badge } from '@components/Badge/Badge';
import { Button } from '@components/Button/Button';
import { Card } from '@components/Card/Card';
import { Drawer } from '@components/Drawer/Drawer';
import { EmptyState } from '@components/EmptyState/EmptyState';
import { useHeld } from '@components/hooks/usePresence';
import { PersonLink } from '@components/PersonLink/PersonLink';
import { Table, type TableColumn } from '@components/Table/Table';
import { Tag } from '@components/Tag/Tag';
import type { ApiFormSubmissionRow, ApiFormSubmissions, ApiPublishedForm } from '@/lib/api';
import { useClass } from '@/lib/classContext';
import { assignmentStatus, formatInstant } from '@/lib/dateUtils';
import { useSchoolTimezone } from '@/lib/institutions';
import { useNow } from '@/lib/useNow';
import { datesLine } from '../components/edit/dates';
import { FormSkeleton } from '../components/edit/FormSkeleton';
import { FormPaper } from '../components/read/FormPaper';
import { EarlierAnswers } from '../components/review/EarlierAnswers';
import { FoldedCard } from '../components/review/FoldedCard';
import { useFormSubmissions } from '../hooks/useFormSubmissions';
import { toMap } from '../model/answers';
import { isQuestion, nameOf } from '../model/blocks';
import { plural } from '../model/words';
import './responses.scss';

const teamOf = (row: { project_id: string | null; project_name: string | null }) =>
  row.project_name || (row.project_id ? 'A deleted team' : 'No team');
const nameOfRow = (row: ApiFormSubmissionRow) => row.respondent?.name ?? teamOf(row);

/** One submission: every question with its answer, then what was answered to a question that has changed since. */
function Submission({ form, row }: { form: ApiPublishedForm; row: ApiFormSubmissionRow }) {
  const nameOfPerson = (id: string) => row.people.find((p) => p.user_id === id)?.name ?? 'A former member';
  // The people are those it says something about, so a question about each member that nobody answered is on no card.
  const skipped = row.people.length ? [] : form.blocks.filter((b) => isQuestion(b) && b.asked === 'each_member');
  return (
    <div className="fb-responses__one">
      <FormPaper readOnly blocks={form.blocks} use="assignment" teamName={teamOf(row)} people={row.people} values={toMap(row.answers)} />
      {skipped.length ? (
        <p className="fb-what">Asked about each member, with no answer: {skipped.map((b) => `“${nameOf(b)}”`).join(', ')}</p>
      ) : null}
      <EarlierAnswers answers={row.earlier} nameOfPerson={nameOfPerson} />
    </div>
  );
}

/** "Submitted <when>, last changed <when>": the second only when it reads as another time. */
function whenOf(row: ApiFormSubmissionRow): string {
  const [first, last] = [formatInstant(row.submitted_at), formatInstant(row.updated_at)];
  return `Submitted ${first}${last === first ? '' : `, last changed ${last}`}`;
}

function Submissions({ form, rows, onRead }: { form: ApiPublishedForm; rows: ApiFormSubmissionRow[]; onRead: (row: ApiFormSubmissionRow) => void }) {
  const team: TableColumn<ApiFormSubmissionRow> = { key: 'team', label: 'Team', className: 'fb-responses__cell', rowHeader: form.filled_in_by === 'team', render: teamOf };
  const columns: TableColumn<ApiFormSubmissionRow>[] = [
    ...(form.filled_in_by === 'team' ? [team] : [
      {
        key: 'student', label: 'Student', className: 'fb-responses__cell', rowHeader: true,
        render: (row: ApiFormSubmissionRow) =>
          (row.respondent ? <PersonLink person={{ id: row.respondent.user_id, name: row.respondent.name }} /> : '—'),
      },
      team,
    ]),
    {
      key: 'submitted', label: 'Submitted', className: 'fb-responses__cell',
      render: (row) => (
        <span className="fb-responses__when">
          {formatInstant(row.submitted_at)}
          {row.late ? <Tag>Late</Tag> : null}
        </span>
      ),
    },
    {
      key: 'read', label: <span className="gt-visually-hidden">Answers</span>, className: 'fb-responses__cell fb-responses__read',
      render: (row) => (
        <Button size="sm" variant="ghost" onClick={() => onRead(row)}>
          Read{' '}<span className="gt-visually-hidden">the answers of {nameOfRow(row)}{row.respondent ? `, ${teamOf(row)}` : ''}</span>
        </Button>
      ),
    },
  ];
  return (
    <Card padded={false}>
      <Table caption="Submissions" columns={columns} rows={rows} rowKey={(row) => `${row.project_id}|${row.respondent?.user_id}`} />
    </Card>
  );
}

function NotSubmitted({ rows, byTeam }: { rows: ApiFormSubmissions['not_submitted']; byTeam: boolean }) {
  if (!rows.length) return null;
  // A student is here once for each of their teams.
  const count = byTeam ? plural(rows.length, 'team') : plural(new Set(rows.map((r) => r.user_id)).size, 'student');
  return (
    <FoldedCard title="Not submitted yet" subtitle={count}>
      <ul className="fb-responses__missing">
        {rows.map((r) => (
          <li key={`${r.project_id}|${r.user_id}`}>
            {r.user_id
              ? <><PersonLink person={{ id: r.user_id, name: r.name || 'A student' }} />{' '}<span className="fb-what">{teamOf(r)}</span></>
              : teamOf(r)}
          </li>
        ))}
      </ul>
    </FoldedCard>
  );
}

/** Who submitted a custom assignment, and what (`/app/modules/custom/:assignmentId`). The route guard keeps it to the class instructor. */
export default function CustomResponsesPage() {
  const { assignmentId } = useParams<{ assignmentId: string }>();
  const { selectedClass } = useClass();
  const zone = useSchoolTimezone(selectedClass?.institution_id);
  const { loading, error, assignment, data, retry } = useFormSubmissions(selectedClass?.id, assignmentId);
  const now = useNow(30000);
  const [open, setOpen] = useState<ApiFormSubmissionRow | null>(null);
  // The drawer goes on showing its submission while it leaves.
  const shown = useHeld(open);

  if (loading) return <div className="fb-responses"><FormSkeleton /></div>;
  if (error || !assignment || !data) {
    return (
      <div className="fb-responses">
        <EmptyState variant="error" titleAs="h2" title="The responses could not be loaded" description={error} onRetry={retry} />
      </div>
    );
  }

  const { form, submissions } = data;
  const byTeam = (form?.filled_in_by ?? assignment.form_filled_in_by) === 'team';
  const status = assignmentStatus(assignment, now);
  const total = plural(data.total_count, byTeam ? 'team' : 'student');
  const editor = { to: `/app/forms/assignment/${assignment.id}`, state: { assignmentName: assignment.Title } };

  let content;
  if (form && submissions.length) content = <Submissions form={form} rows={submissions} onRead={setOpen} />;
  else if (!form || status === 'draft') {
    content = (
      <EmptyState
        icon={<Inbox size={28} />}
        titleAs="h2"
        title="Students see this once you publish it"
        description="You publish it from its form."
        action={<Button {...editor}>Go to the form</Button>}
      />
    );
  } else {
    content = (
      <EmptyState
        icon={<Inbox size={28} />}
        titleAs="h2"
        title="No submissions yet"
        description={`${total} ${data.total_count === 1 ? 'is' : 'are'} asked to fill this in.`}
      />
    );
  }

  return (
    <div className="fb-responses">
      <header className="fb-responses__head">
        <div>
          <h1>{assignment.Title}</h1>
          <p className="fb-responses__facts">
            <Badge status={`assignment.${status}`} />
            {status === 'draft' ? null : <strong>{data.submitted_count} of {total} submitted</strong>}
          </p>
          <p>{datesLine(assignment, zone)}</p>
        </div>
        <Button variant="outline" {...editor}>Edit form</Button>
      </header>
      {content}
      <NotSubmitted rows={data.not_submitted} byTeam={byTeam} />
      <Drawer
        open={open !== null}
        onClose={() => setOpen(null)}
        width={640}
        title={shown ? nameOfRow(shown) : ''}
        subtitle={shown ? `${shown.respondent ? `${teamOf(shown)}. ` : ''}${whenOf(shown)}` : ''}
      >
        {form && shown ? <Submission form={form} row={shown} /> : null}
      </Drawer>
    </div>
  );
}
