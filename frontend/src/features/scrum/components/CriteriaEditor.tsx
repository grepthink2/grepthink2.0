import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Plus, X } from 'lucide-react';
import { Button } from '@components/Button/Button';
import { FoldList } from '@components/Fold/Fold';
import { useReorder } from '@components/hooks/useReorder';
import { IconButton } from '@components/IconButton/IconButton';
import { Input } from '@components/Input/Input';
import { OrderControls } from '@components/OrderControls/OrderControls';
import { SwapLabel } from '@components/SwapLabel/SwapLabel';
import { CRITERIA_MAX, CRITERION_MAX } from '../utils/criteria';
import './CriteriaEditor.scss';

interface Props {
  /**
   * The rows as typed, blank ones included: `cleanCriteria` (utils/criteria.ts) makes them the list saved. While the
   * editor is open only its own changes reach them: it knows each row by an id of its own.
   */
  value: string[];
  /** The next rows. Focus moves to a row the parent then draws, so it sets them at once. */
  onChange: (rows: string[]) => void;
  /** Focus the first row when the editor opens. */
  autoFocus?: boolean;
}

/** Where focus goes once the rows are drawn again: a row's text or one of its moves, or Add. */
type FocusTarget = { id: string; part: 'text' | 'up' | 'down' } | 'add';

interface Row {
  id: string;
  text: string;
}

/** A row's length as a story saves it: trimmed, as `criteriaFit` and the API count it. */
const savedLength = (row: string) => row.trim().length;

/**
 * A story's acceptance criteria as an ordered list of short statements: add one (the button, or Enter
 * in the last one), edit it in place, move it up or down, remove it. A row is trimmed when it loses
 * focus, and everything here counts the trimmed text, as `criteriaFit` (which gates a form's Save) and
 * the API do: a row past 300 characters is flagged on the kit Input (its error line, invalid) and
 * kept, never cut, with its count shown from 240; at 20 criteria Add is off and a hint, in a polite
 * live region, says why. Blank rows count for nothing: a form drops them.
 *
 * A row keeps its id while the editor is open, so a moved criterion glides to its place and a removed one folds. The
 * form still holds plain text. Focus follows the moved criterion, or takes its other move when this one reached an end
 * and is off; after a remove it goes to the criterion that took the row's place, else to Add.
 */
export default function CriteriaEditor({ value, onChange, autoFocus = false }: Props) {
  const labelId = useId();
  const hintId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const [ids, setIds] = useState(() => value.map((_, i) => `row-${i}`));
  const made = useRef(value.length);
  const [moved, setMoved] = useState<string | null>(null);
  const rows = value.map((text, i): Row => ({ id: ids[i], text }));
  useReorder(listRef, { order: ids.join(' '), moved });
  /** The rows as they are now: a row on its way out still holds the handlers of the render that had it. */
  const latest = useRef(rows);
  useLayoutEffect(() => { latest.current = rows; });
  const addRef = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef<FocusTarget | null>(null);
  const filled = value.filter((row) => row.trim()).length;
  const atLimit = filled >= CRITERIA_MAX;
  const hint = !atLimit
    ? ''
    : filled > CRITERIA_MAX
      ? `${filled} of ${CRITERIA_MAX}: remove one to save`
      : `${CRITERIA_MAX} of ${CRITERIA_MAX}: a story holds no more`;

  // After every draw: hand focus to where the last change asked for it, if anywhere.
  useEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    pendingFocus.current = null;
    if (target === 'add') {
      addRef.current?.focus();
      return;
    }
    const row = [...(listRef.current?.querySelectorAll<HTMLElement>('[data-reorder-id]') ?? [])]
      .find((el) => el.dataset.reorderId === target.id);
    // Without a scroll: a row just added has no height yet, and its fold brings it into view once it has.
    row?.querySelector<HTMLElement>(target.part === 'text' ? 'input' : `[data-direction="${target.part}"]`)
      ?.focus({ preventScroll: target.part === 'text' });
  });

  const change = (next: Row[], focus: FocusTarget, movedId: string | null = null) => {
    pendingFocus.current = focus;
    latest.current = next;
    setIds(next.map((row) => row.id));
    setMoved(movedId);
    onChange(next.map((row) => row.text));
  };
  const setText = (id: string, text: string) => {
    if (latest.current.some((row) => row.id === id && row.text !== text)) {
      onChange(latest.current.map((row) => (row.id === id ? text : row.text)));
    }
  };
  const add = () => {
    if (atLimit) return;
    const id = `row-${made.current++}`;
    change([...rows, { id, text: '' }], { id, part: 'text' });
  };
  const remove = (i: number) => {
    const next = rows.filter((_, j) => j !== i);
    change(next, next.length > 0 ? { id: next[Math.min(i, next.length - 1)].id, part: 'text' } : 'add');
  };
  const move = (i: number, part: 'up' | 'down') => {
    const to = part === 'up' ? i - 1 : i + 1;
    if (to < 0 || to >= rows.length) return;
    const next = [...rows];
    [next[i], next[to]] = [next[to], next[i]];
    const other = part === 'up' ? 'down' : 'up';
    const ended = to === (part === 'up' ? 0 : rows.length - 1);
    change(next, { id: rows[i].id, part: ended ? other : part }, rows[i].id);
  };
  /** Enter in the last row starts the next one, unless that row is still blank or the list is full. */
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>, i: number) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
    if (i !== value.length - 1 || !value[i].trim() || atLimit) return;
    e.preventDefault();
    add();
  };
  /** The row's count, from 80% of the limit: a help line, or past the limit its error. */
  const countOf = (row: string) => {
    const length = savedLength(row);
    const count = `${length} of ${CRITERION_MAX} characters`;
    if (length > CRITERION_MAX) return { error: count };
    return length >= CRITERION_MAX * 0.8 ? { helperText: count } : {};
  };

  const renderRow = ({ id, text }: Row) => {
    const i = ids.indexOf(id);
    return (
      <div className="criteria-editor__item">
        <div className="criteria-editor__row" data-reorder-id={id}>
          <Input
            className="criteria-editor__field"
            label={`Criterion ${i + 1}`}
            hideLabel
            compact
            value={text}
            {...countOf(text)}
            placeholder={i === 0 ? 'The user can…' : undefined}
            autoFocus={autoFocus && i === 0}
            onChange={(e) => setText(id, e.target.value)}
            // The row as a story saves it, once the cursor leaves it.
            onBlur={(e) => setText(id, e.target.value.trim())}
            onKeyDown={(e) => onKeyDown(e, i)}
          />
          <span className="criteria-editor__moves">
            <OrderControls
              inline
              name={`criterion ${i + 1}`}
              first={i === 0}
              last={i === rows.length - 1}
              onMove={(direction) => move(i, direction)}
            />
            <IconButton
              size="sm"
              ariaLabel={`Remove criterion ${i + 1}`}
              tooltip="Remove"
              onClick={() => remove(i)}
            >
              <X size={14} />
            </IconButton>
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="criteria-editor" role="group" aria-labelledby={labelId}>
      <span className="criteria-editor__label" id={labelId}>Acceptance criteria</span>
      <div className="criteria-editor__list" ref={listRef}>
        <FoldList as="ol" items={rows} itemKey={(row) => row.id} renderItem={renderRow} />
      </div>
      <div className="criteria-editor__foot">
        <Button
          ref={addRef}
          variant="ghost"
          size="sm"
          iconLeft={<Plus size={14} />}
          disabled={atLimit}
          aria-describedby={atLimit ? hintId : undefined}
          onClick={add}
        >
          Add criterion
        </Button>
        {/* Always in place, so its text is spoken when the list fills. */}
        <span className="criteria-editor__hint" id={hintId} aria-live="polite">
          <SwapLabel name={hint}>{hint}</SwapLabel>
        </span>
      </div>
    </div>
  );
}
