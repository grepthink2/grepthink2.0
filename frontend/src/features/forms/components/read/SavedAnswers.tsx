import { answerInWords, isEmpty, keyOf } from '../../model/answers';
import { ROLE_LABEL } from '../../model/labels';
import type { Answer, AnswerMap, Person, QuestionBlock } from '../../model/types';

/** What other roles answered to a question, read-only: each with its role, and whom it is about. */
export function SavedAnswers({ block, answers, people }: { block: QuestionBlock; answers: Answer[]; people: Person[] }) {
  if (!answers.length) return null;
  const place = (a: Answer) => people.findIndex((p) => p.user_id === a.subject_id);
  return (
    <dl className="fb-saved">
      {[...answers].sort((a, b) => place(a) - place(b)).map((a) => {
        const person = people.find((p) => p.user_id === a.subject_id)?.name;
        const who = [a.role ? ROLE_LABEL[a.role] : '', person].filter(Boolean).join(', ');
        return (
          <div key={`${a.role}|${a.subject_id}`}>
            <dt>{who}</dt>
            <dd>{answerInWords(block, a.value)}</dd>
          </div>
        );
      })}
    </dl>
  );
}

/** What a respondent answered to a question, in words: once, or about each person, in their order. */
export function ReadAnswers({ block, people, values }: { block: QuestionBlock; people: Person[]; values: AnswerMap }) {
  const words = (subject_id: string | null) => {
    const value = values[keyOf({ block_id: block.id, role: null, subject_id })];
    return value === undefined || isEmpty(value) ? <span className="fb-what">No answer</span> : answerInWords(block, value);
  };
  if (block.asked === 'once') return <p className="fb-read">{words(null)}</p>;
  return (
    <dl className="fb-saved">
      {people.map((p) => <div key={p.user_id}><dt>{p.name}</dt><dd>{words(p.user_id)}</dd></div>)}
    </dl>
  );
}
