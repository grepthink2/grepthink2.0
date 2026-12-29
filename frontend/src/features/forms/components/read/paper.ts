/** What of a form is on one reader's paper. */
import { answerersAmong, isEmpty } from '../../model/answers';
import { groups, isColumn, isQuestion, nameOf, runs, type Run } from '../../model/blocks';
import { ROLE_LABEL } from '../../model/labels';
import type { Answer, Block, FormUse, Person, QuestionBlock, Role, SectionBlock } from '../../model/types';
import { listOf } from '../../model/words';

export interface PaperSection {
  section: SectionBlock | null;
  runs: Run[];
  /** Who answers the questions that are not on this paper. */
  elsewhere: string;
}

export interface Reader {
  use: FormUse;
  people: Person[];
  roles?: Role[];
  others: Answer[];
}

/** "The Meeting TA also answers “Product”." One sentence for each set of roles. */
function whoElse(questions: QuestionBlock[]): string {
  const byRoles = new Map<string, { roles: string[]; names: string[] }>();
  questions.forEach((b) => {
    const roles = (b.answered_by ?? []).map((r) => `the ${ROLE_LABEL[r]}`);
    const entry = byRoles.get(roles.join()) ?? { roles, names: [] };
    entry.names.push(`“${nameOf(b)}”`);
    byRoles.set(roles.join(), entry);
  });
  return [...byRoles.values()]
    .map(({ roles, names }) => `T${listOf(roles).slice(1)} also ${roles.length > 1 ? 'answer' : 'answers'} ${listOf(names)}.`)
    .join(' ');
}

/**
 * The Sections this reader has something in. A question is on the paper when they answer it or someone has
 * answered it; so is a Number standing in a table with one of those, so that the table keeps its columns. A
 * question for each person is not there at all when there is nobody.
 */
export function paperOf(blocks: Block[], { use, people, roles, others }: Reader): PaperSection[] {
  const typesAs = use === 'final_review' ? roles : undefined;
  const answered = new Set(others.filter((a) => !isEmpty(a.value)).map((a) => a.block_id));
  const shown = (b: QuestionBlock) => answerersAmong(b, typesAs).length > 0 || answered.has(b.id);

  return groups(blocks).flatMap(({ section, items }): PaperSection[] => {
    const asked = items.filter((b) => !isQuestion(b) || b.asked === 'once' || people.length > 0);
    const beside = new Set(runs(asked).flatMap((r) =>
      ('columns' in r && r.columns.some(shown) ? r.columns.filter((b) => b.kind === 'number').map((b) => b.id) : [])));
    const kept = asked.filter((b) => !isQuestion(b) || shown(b) || (isColumn(b) && beside.has(b.id)));
    // A Section that asks something is there for its questions; one that only tells is there for everyone.
    const empty = items.some(isQuestion) ? !kept.some(isQuestion) : !items.length && !section?.intro_md.trim();
    if (empty) return [];
    return [{ section, runs: runs(kept), elsewhere: whoElse(asked.filter(isQuestion).filter((b) => !kept.includes(b))) }];
  });
}
