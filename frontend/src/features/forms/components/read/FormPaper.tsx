import { Card } from '@components/Card/Card';
import { isEmpty } from '../../model/answers';
import { isQuestion, nameOf, type Run } from '../../model/blocks';
import type {
  Answer, AnswerErrors, AnswerMap, Block, EvidenceMap, EvidenceSource, FormUse, Person, QuestionBlock, Role,
} from '../../model/types';
import type { OnAnswer } from './AnswerField';
import { AnswerInput } from './AnswerInput';
import { EvidenceCard, type EvidenceLink } from './EvidenceCard';
import { Md } from './Md';
import { MemberTable } from './MemberTable';
import { paperOf } from './paper';
import { ReadAnswers, SavedAnswers } from './SavedAnswers';
import './read.scss';

export interface FormPaperProps {
  blocks: Block[];
  use: FormUse;
  teamName: string;
  /** Whom the questions "for each team member" are about: teammates alone, when a student answers for themself. */
  people: Person[];
  /** The roles the viewer types as. Not given on an assignment; empty for someone who only reads. */
  roles?: Role[];
  /** What has been typed, by `keyOf()`. */
  values: AnswerMap;
  /** Without it the paper is inert. A Number is reported as its text until that reads as an answer. */
  onChange?: OnAnswer;
  /** The answers in words, whole, in place of the inputs: a submission someone else reads. @default false */
  readOnly?: boolean;
  /** Other roles' saved answers, drawn read-only. */
  others?: Answer[];
  evidence?: EvidenceMap;
  evidenceLinks?: Partial<Record<EvidenceSource, EvidenceLink>>;
  disabled?: boolean;
  /** Messages by `keyOf()`, or by a block's id for the whole question. */
  errors?: AnswerErrors;
}

const NOBODY: Answer[] = [];

/** A form as the person filling it in meets it: a card for each Section. */
export function FormPaper({
  blocks, use, teamName, people, roles, values, onChange, readOnly = false, others = NOBODY, evidence = {}, evidenceLinks = {}, disabled, errors,
}: FormPaperProps) {
  const saved = others.filter((a) => !isEmpty(a.value) && !(a.role && roles?.includes(a.role)));
  const typing = { people, roles: use === 'final_review' ? roles : undefined, values, onChange, disabled, errors };

  const question = (b: QuestionBlock) => (
    <>
      <h3>{nameOf(b)}{b.required ? <>{' '}<span className="fb-what">Required</span></> : null}</h3>
      <Md>{b.guidelines_md}</Md>
      {readOnly ? <ReadAnswers block={b} people={people} values={values} /> : <AnswerInput block={b} anyLength={use === 'project_description'} {...typing} />}
      <SavedAnswers block={b} people={people} answers={saved.filter((a) => a.block_id === b.id)} />
    </>
  );
  const run = (r: Run) => {
    if ('columns' in r) {
      return (
        <div key={r.columns[0].id} className="fb-paper__block">
          {r.columns.filter((b) => b.guidelines_md.trim()).map((b) => (
            <div key={b.id}><h3>{nameOf(b)}</h3><Md>{b.guidelines_md}</Md></div>
          ))}
          <MemberTable columns={r.columns} others={saved} readOnly={readOnly} {...typing} />
        </div>
      );
    }
    const b = r.block;
    return (
      <div key={b.id} className="fb-paper__block">
        {b.kind === 'text' ? <Md>{b.body_md}</Md> : null}
        {b.kind === 'evidence' ? (
          <EvidenceCard source={b.source} data={evidence[b.source]} teamName={teamName} people={people} link={evidenceLinks[b.source]} />
        ) : null}
        {isQuestion(b) ? question(b) : null}
      </div>
    );
  };

  return (
    <div className="fb-papers">
      {paperOf(blocks, { use, people, roles, others: saved }).map((s) => (
        <Card key={s.section?.id ?? 'opening'}>
          <div className="fb-paper">
            {s.section ? <header><h2>{nameOf(s.section)}</h2><Md>{s.section.intro_md}</Md></header> : null}
            {s.runs.map(run)}
            {s.elsewhere ? <p className="fb-what">{s.elsewhere}</p> : null}
          </div>
        </Card>
      ))}
    </div>
  );
}
