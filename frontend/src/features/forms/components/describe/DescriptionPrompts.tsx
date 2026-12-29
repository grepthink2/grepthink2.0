import { keyOf } from '../../model/answers';
import type { AnswerErrors, AnswerMap, Block, Person } from '../../model/types';
import { FormPaper } from '../read/FormPaper';
import './describe.scss';

export interface DescriptionPromptsProps {
  /** A description template's blocks. */
  blocks: Block[];
  /** What is typed, by `keyOf()`. */
  values: AnswerMap;
  onChange: (values: AnswerMap) => void;
  /** Messages by a block's id. */
  errors?: AnswerErrors;
}

const NOBODY: Person[] = [];

/** The prompts of Create Project's Template mode, each under its label. The template's preview draws them with it too. */
export default function DescriptionPrompts({ blocks, values, onChange, errors }: DescriptionPromptsProps) {
  return (
    <div className="fb-prompts">
      <FormPaper
        blocks={blocks}
        use="project_description"
        teamName=""
        people={NOBODY}
        values={values}
        onChange={(key, value) => onChange({ ...values, [keyOf(key)]: value })}
        errors={errors}
      />
    </div>
  );
}
