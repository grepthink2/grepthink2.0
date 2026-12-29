import type { ReactNode } from 'react';
import { Avatar } from '@components/Avatar/Avatar';
import { Button } from '@components/Button/Button';
import { Table, type TableColumn } from '@components/Table/Table';
import { answerers, answerersAmong, answerInWords, isEmpty, keyOf } from '../../model/answers';
import { nameOf, range } from '../../model/blocks';
import { KIND_LABEL, ROLE_LABEL } from '../../model/labels';
import type { Answer, AnswerErrors, AnswerMap, Person, QuestionBlock, Role } from '../../model/types';
import { listOf } from '../../model/words';
import { AnswerField, type OnAnswer } from './AnswerField';
import { FieldError } from './FieldError';
import './read.scss';

export interface MemberTableProps {
  /** Neighbouring questions asked for each member, each a Number or a Short answer. */
  columns: QuestionBlock[];
  people: Person[];
  /** The roles the viewer types as; every role that answers when it is not given. */
  roles?: Role[];
  values?: AnswerMap;
  /** Without it the inputs are inert. */
  onChange?: OnAnswer;
  disabled?: boolean;
  /** The answers in words, in place of the inputs. @default false */
  readOnly?: boolean;
  /** What other roles answered, read-only in its cell. */
  others?: Answer[];
  /** The block that is open, in the editor. */
  openId?: string | null;
  /** Makes each heading a button that opens its block. */
  onOpen?: (id: string) => void;
  /** Messages by `keyOf()` in a cell, or by a block's id under its heading. */
  errors?: AnswerErrors;
  /** What stands under a block's heading, by its id. */
  marks?: Record<string, ReactNode>;
}

interface Column {
  key: string;
  block: QuestionBlock;
  /** The roles whose answers the column holds. Several share a Short answer's column; a Number has one for each. */
  by: (Role | null)[];
}

const columnsOf = (blocks: QuestionBlock[]): Column[] => blocks.flatMap((block): Column[] => {
  const by = answerers(block);
  return block.kind === 'number'
    ? by.map((role) => ({ key: `${block.id}-${role ?? ''}`, block, by: [role] }))
    : [{ key: block.id, block, by }];
});

function whoAnswers({ block, by }: Column): string {
  if (by.length > 1) return `${by.length} people`;
  return by[0] && block.answered_by ? ROLE_LABEL[by[0]] : '';
}

/** Questions asked for each member, side by side: a row for each person, a column for each block. */
export function MemberTable({
  columns, people, roles, values = {}, onChange, disabled, readOnly = false, others = [], openId, onOpen, errors = {}, marks = {},
}: MemberTableProps) {
  if (!people.length || !columns.length) return null;

  const heading = (column: Column) => {
    const { block } = column;
    const who = whoAnswers(column);
    const what = block.kind === 'number' ? range(block) : KIND_LABEL[block.kind];
    return (
      <span className="fb-col__head" data-reorder-id={onOpen ? column.key : undefined}>
        {onOpen ? (
          <Button size="sm" variant="ghost" pressed={openId === block.id} data-opens={block.id} onClick={() => onOpen(block.id)}>
            <span className="gt-visually-hidden">Edit</span>{' '}{nameOf(block)}
          </Button>
        ) : <strong>{nameOf(block)}</strong>}
        {who ? <span className="fb-what">{who}</span> : null}
        <span className="fb-what">{what}{block.required ? ' · Required' : ''}</span>
        {errors[block.id] ? <FieldError>{errors[block.id]}</FieldError> : null}
        {marks[block.id]}
      </span>
    );
  };

  const cell = ({ block, by }: Column, person: Person) => {
    if (readOnly) {
      const value = values[keyOf({ block_id: block.id, role: null, subject_id: person.user_id })];
      return value === undefined || isEmpty(value)
        ? <span className="fb-what">–<span className="gt-visually-hidden"> no answer</span></span>
        : <span className="fb-cell__saved">{answerInWords(block, value)}</span>;
    }
    const may = answerersAmong(block, roles).filter((r) => by.includes(r));
    // At rest a column that several roles share shows what each answered, or one empty input: a picture of the column.
    const filled = may.filter((role) => !isEmpty(values[keyOf({ block_id: block.id, role, subject_id: person.user_id })]));
    const mine = onChange || roles ? may : filled.length ? filled : may.slice(0, 1);
    const saved = others.filter((a) => a.block_id === block.id && a.subject_id === person.user_id
      && by.includes(a.role) && !mine.includes(a.role) && !isEmpty(a.value));
    if (!mine.length && !saved.length) {
      const whose = by.flatMap((r) => (r ? [ROLE_LABEL[r]] : []));
      return <span className="fb-what" title={`${listOf(whose)} ${whose.length > 1 ? 'answer' : 'answers'} this`}>–<span className="gt-visually-hidden"> not yours to answer</span></span>;
    }
    return (
      <div className="fb-cell">
        {mine.map((role) => (
          <AnswerField
            key={role ?? ''}
            block={block}
            answerKey={{ block_id: block.id, role, subject_id: person.user_id }}
            label={[nameOf(block), person.name, role && answerers(block).length > 1 ? ROLE_LABEL[role] : ''].filter(Boolean).join(', ')}
            hideLabel
            compact
            values={values}
            onChange={onChange}
            disabled={disabled}
            errors={errors}
          />
        ))}
        {saved.map((a) => (
          <span key={a.role ?? ''} className="fb-cell__saved">
            {by.length > 1 && a.role ? <><span className="fb-what">{ROLE_LABEL[a.role]}</span>{' '}</> : null}
            {answerInWords(block, a.value)}
          </span>
        ))}
      </div>
    );
  };

  const tableColumns: TableColumn<Person>[] = [
    {
      key: 'person', label: 'Student', rowHeader: true, className: 'fb-col-person',
      render: (p) => <span className="fb-person"><Avatar name={p.name} size="xs" decorative />{p.name}</span>,
    },
    ...columnsOf(columns).map((column): TableColumn<Person> => ({
      key: column.key,
      className: `fb-col fb-col--${column.block.kind}${openId === column.block.id ? ' fb-col--open' : ''}`,
      label: heading(column),
      render: (p) => cell(column, p),
    })),
  ];
  return (
    <div className="fb-table">
      <Table
        dense
        caption={`For each team member: ${columns.map(nameOf).join(', ')}`}
        columns={tableColumns}
        rows={people}
        rowKey={(p) => p.user_id}
      />
    </div>
  );
}
