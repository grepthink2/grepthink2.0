import { answerInWords } from '../../model/answers';
import { ROLE_LABEL } from '../../model/labels';
import type { Answer, Person, QuestionBlock } from '../../model/types';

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
