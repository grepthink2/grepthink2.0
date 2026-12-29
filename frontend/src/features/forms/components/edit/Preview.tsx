import { useState } from 'react';
import { Alert } from '@components/Alert/Alert';
import { Avatar } from '@components/Avatar/Avatar';
import { Card } from '@components/Card/Card';
import MarkdownText from '@components/Markdown/MarkdownText';
import { SegmentedControl } from '@components/SegmentedControl/SegmentedControl';
import { Toggle } from '@components/Toggle/Toggle';
import { keyOf } from '../../model/answers';
import { describe } from '../../model/describe';
import { FIXED_SCORES } from '../../model/fixedScores';
import { ROLE_LABEL } from '../../model/labels';
import { guideOf, studentsRead } from '../../model/load';
import type { AnswerMap, Block, EvidenceMap, FormUse, Person, Role, Team } from '../../model/types';
import DescriptionPrompts from '../describe/DescriptionPrompts';
import { FormPaper, type FormPaperProps } from '../read/FormPaper';
import type { FormFactsProps } from './FormFacts';
import { studentsLine } from './facts';
import { StudentGuide } from './StudentGuide';
import { TeamPicker } from './TeamPicker';
import './forms.scss';

export type Viewer = Role | 'student';

export interface PreviewProps {
  use: FormUse;
  title: string;
  form: FormFactsProps['form'];
  blocks: Block[];
  team: Team | null;
  teams: Team[];
  onTeam: (id: string) => void;
  /** Whom the questions "for each team member" are about. */
  people: Person[];
  evidence: EvidenceMap;
  /** Whose paper a review form's is. An assignment's is a student's. */
  viewer: Viewer;
  onViewer: (viewer: Viewer) => void;
  onTeamPage: (on: boolean) => void;
}

const VIEWERS: { value: Viewer; label: string }[] = [
  { value: 'review_ta', label: ROLE_LABEL.review_ta },
  { value: 'meeting_ta', label: ROLE_LABEL.meeting_ta },
  { value: 'instructor', label: ROLE_LABEL.instructor },
  { value: 'student', label: 'Student' },
];

/** The paper, which takes answers and forgets them. */
function TryIt(props: Omit<FormPaperProps, 'values' | 'onChange'>) {
  const [values, setValues] = useState<AnswerMap>({});
  return <FormPaper {...props} values={values} onChange={(key, value) => setValues((v) => ({ ...v, [keyOf(key)]: value }))} />;
}

const NOT_SAVED = 'Try it: this is a preview, and nothing you type here is saved.';

/** A description template as Create Project asks it, and the description that makes. */
function TryDescription({ blocks }: { blocks: Block[] }) {
  const [values, setValues] = useState<AnswerMap>({});
  const made = describe(blocks, values);
  return (
    <div className="fb-preview">
      <Alert tone="info">{NOT_SAVED}</Alert>
      <Card title="Project Description" titleAs="h2"><DescriptionPrompts blocks={blocks} values={values} onChange={setValues} /></Card>
      <Card title="The description this makes" titleAs="h2">
        {made ? <MarkdownText variant="document">{made}</MarkdownText> : <p className="fb-hint">Answer a prompt to see it.</p>}
      </Card>
    </div>
  );
}

/** The form as one of its readers gets it. */
export function Preview(props: PreviewProps) {
  return props.use === 'project_description' ? <TryDescription blocks={props.blocks} /> : <PreviewWithTeam {...props} />;
}

function PreviewWithTeam({ use, title, form, blocks, team, teams, onTeam, people, evidence, viewer, onViewer, onTeamPage }: PreviewProps) {
  const review = use === 'final_review';
  const asStudent = review && viewer === 'student';
  const first = team?.members[0];
  const read = studentsRead(blocks).length;
  return (
    <div className="fb-preview">
      <div className="fb-preview__bar">
        <TeamPicker label="Team" team={team} teams={teams} onTeam={onTeam} />
        {review ? <SegmentedControl size="sm" ariaLabel="Seen as" value={viewer} onChange={onViewer} options={VIEWERS} /> : null}
        {!review && team && first ? (
          <span className="fb-person">
            {form.filledInBy === 'team'
              ? `Anyone on ${team.name}, once for the team`
              : <><Avatar name={first.name} size="xs" decorative />As {first.name}, a student on {team.name}</>}
          </span>
        ) : null}
      </div>
      <Alert tone="info">
        {asStudent
          ? `${studentsLine({ on: form.teamPageOn, published: form.published, read })} They never see guidelines, scores or answers.`
          : NOT_SAVED}
        {!asStudent && !team ? ' The class has no team yet, so what is asked for each team member is not here.' : null}
      </Alert>
      {asStudent ? (
        <>
          {form.teamPageOn ? <Toggle label="Show to students" checked onChange={() => onTeamPage(false)} /> : null}
          <StudentGuide guide={guideOf(title, blocks)} off={form.teamPageOn ? undefined : () => onTeamPage(true)} teamLine={team?.name} />
        </>
      ) : (
        <TryIt
          key={`${team?.id}-${viewer}`}
          use={use}
          blocks={review ? [...FIXED_SCORES, ...blocks] : blocks}
          teamName={team?.name ?? 'The team'}
          people={people}
          roles={review && viewer !== 'student' ? [viewer] : undefined}
          evidence={evidence}
        />
      )}
    </div>
  );
}
