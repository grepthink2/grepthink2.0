import type { ApiEarlierAnswer } from '@/lib/api';
import { answerInWords } from '../../model/answers';
import { isQuestion, nameOf } from '../../model/blocks';
import { ROLE_LABEL } from '../../model/labels';
import { plural } from '../../model/words';
import { FoldedCard } from './FoldedCard';

/** Answers to a question that has changed since, or about someone who left the team, each under it as it was asked. */
export function EarlierAnswers({ answers, nameOfPerson }: { answers: ApiEarlierAnswer[]; nameOfPerson: (userId: string) => string }) {
  if (!answers.length) return null;
  return (
    <FoldedCard title="From an earlier version" subtitle={`${plural(answers.length, 'answer')} to a question that changed, or about someone who left the team`}>
      <dl className="fb-earlier">
        {answers.map((a) => (
          <div key={`${a.block_id}|${a.role}|${a.subject_id}`}>
            <dt>{nameOf(a.block)}</dt>
            <dd className="fb-what">
              {[a.role ? ROLE_LABEL[a.role] : '', a.subject_id ? `about ${nameOfPerson(a.subject_id)}` : ''].filter(Boolean).join(', ')}
            </dd>
            <dd>{isQuestion(a.block) ? answerInWords(a.block, a.value) : null}</dd>
          </div>
        ))}
      </dl>
    </FoldedCard>
  );
}
