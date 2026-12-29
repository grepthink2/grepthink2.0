import { Avatar } from '@components/Avatar/Avatar';
import { answerersAmong, keyOf } from '../../model/answers';
import { nameOf } from '../../model/blocks';
import { ROLE_LABEL } from '../../model/labels';
import type { AnswerErrors, AnswerMap, Person, QuestionBlock, Role } from '../../model/types';
import { AnswerField, type OnAnswer } from './AnswerField';
import { FieldError } from './FieldError';
import './read.scss';

export interface AnswerInputProps {
  block: QuestionBlock;
  /** Whom a question "for each team member" is asked about. */
  people: Person[];
  /** The roles the viewer types as; every role that answers when it is not given. */
  roles?: Role[];
  values: AnswerMap;
  /** Without it the inputs are inert. */
  onChange?: OnAnswer;
  disabled?: boolean;
  /** Its text may be of any length. @default false */
  anyLength?: boolean;
  /** Messages by `keyOf()`, or by the block's id for the whole question. */
  errors?: AnswerErrors;
}

/** The whole answer of one question: once, or one for each person; an input for each role the viewer types as. */
export function AnswerInput({ block, people, roles, values, onChange, disabled, anyLength, errors = {} }: AnswerInputProps) {
  const mine = answerersAmong(block, roles);
  if (!mine.length || (block.asked === 'each_member' && !people.length)) return null;

  // The error of a question with one input is that input's own; otherwise it stands under them all.
  const whole = errors[block.id];
  const only = whole && block.asked === 'once' && mine.length === 1
    ? keyOf({ block_id: block.id, role: mine[0], subject_id: null }) : null;
  const errorsByKey = only ? { [only]: whole, ...errors } : errors;

  const inputs = (person?: Person) => {
    const name = [nameOf(block), person?.name].filter(Boolean).join(', ');
    const fields = mine.map((role) => (
      <AnswerField
        key={role ?? ''}
        block={block}
        answerKey={{ block_id: block.id, role, subject_id: person?.user_id ?? null }}
        label={mine.length > 1 && role ? ROLE_LABEL[role] : name}
        hideLabel={mine.length < 2}
        compact={Boolean(person)}
        values={values}
        onChange={onChange}
        disabled={disabled}
        anyLength={anyLength}
        errors={errorsByKey}
      />
    ));
    return mine.length > 1 ? <div role="group" aria-label={name} className="fb-several">{fields}</div> : fields;
  };

  const tall = block.kind === 'long_answer' || block.kind === 'choice';
  return (
    <>
      {block.asked === 'once' ? inputs() : (
        <ul className={`fb-members${tall ? ' fb-members--tall' : ''}`}>
          {people.map((p) => (
            <li key={p.user_id}>
              <span className="fb-person"><Avatar name={p.name} size="xs" decorative />{p.name}</span>
              {inputs(p)}
            </li>
          ))}
        </ul>
      )}
      {whole && !only ? <FieldError>{whole}</FieldError> : null}
    </>
  );
}
