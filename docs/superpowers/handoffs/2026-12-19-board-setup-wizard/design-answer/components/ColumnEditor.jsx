import React from 'react';
import { Button, Icon, IconButton, InfoPopover, Input } from '@gt/kit';
import { OrderControls } from './OrderControls.jsx';
import { ColumnHeader, StagePip, columnStage } from './ColumnHeader.jsx';

export const COLUMN_LIMITS = { min: 4, max: 8, labelMax: 24 };
let uid = 0;
/** Give every column a stable client key (its id, or a new one for a column not saved yet). */
export const withKeys = (columns) => columns.map((c) => (c.key ? c : { ...c, key: c.id || `new-${++uid}` }));
/** The list as the API takes it: `{ id?, label }`, labels trimmed. */
export const toPayload = (columns) => columns.map((c) => (c.id ? { id: c.id, label: c.label.trim() } : { label: c.label.trim() }));

/** Errors by column key: an empty label, or one already used on this board (ignoring case). */
export function validateColumns(columns) {
  const errors = {};
  const seen = new Map();
  columns.forEach((c) => {
    const name = c.label.trim();
    if (!name) { errors[c.key] = 'Give this column a name'; return; }
    const k = name.toLowerCase();
    if (seen.has(k)) errors[c.key] = `Another column is already called ${seen.get(k)}`;
    else seen.set(k, name);
  });
  return errors;
}

/**
 * ColumnEditor — the board's columns as an ordered list, top to bottom as the board reads left to
 * right. One component for the setup wizard's second step and for Board settings.
 *
 * The first and last rows are anchored: renamed only. They carry what they mean as an icon and text
 * ("Tasks start here", "Counts as done") where the other rows carry Move up, Move down, a grip and
 * Remove. Add inserts above the last row. A control that is off says why, in a Tooltip and in a line
 * under the list. It never yields fewer than `min` or more than `max` columns.
 */
export function ColumnEditor({
  columns, onChange, errors = {}, limits = COLUMN_LIMITS, mode = 'setup', readOnly = false, disabled = false,
  showPreview = true, dragKey: dragKeyProp, dropAt: dropAtProp,
}) {
  const [dragKeyState, setDragKey] = React.useState(null);
  const [dropAtState, setDropAt] = React.useState(null);     // { key, where: 'before' | 'after' }
  const dragKey = dragKeyProp ?? dragKeyState;
  const dropAt = dropAtProp ?? dropAtState;
  const [focusKey, setFocusKey] = React.useState(null);
  const [said, setSaid] = React.useState('');
  const listRef = React.useRef(null);
  const total = columns.length;
  const atMin = total <= limits.min;
  const atMax = total >= limits.max;
  const inUse = mode === 'settings' && columns.some((c, i) => i > 0 && i < total - 1 && c.taskCount > 0);

  React.useEffect(() => {
    if (!focusKey) return;
    listRef.current?.querySelector(`[data-column-key="${focusKey.key}"] ${focusKey.sel || 'input'}`)?.focus();
    setFocusKey(null);
  }, [focusKey]);
  React.useEffect(() => {
    const end = () => { setDragKey(null); setDropAt(null); };
    window.addEventListener('dragend', end); window.addEventListener('drop', end);
    return () => { window.removeEventListener('dragend', end); window.removeEventListener('drop', end); };
  }, []);

  if (readOnly) {
    return (
      <ol className="gt-column-editor__readlist" aria-label="Board columns">
        {columns.map((c, i) => {
          const { stage, fraction } = columnStage(i, total);
          return (
            <li key={c.key || c.id} className="gt-column-editor__readrow">
              <StagePip stage={stage} fraction={fraction} />
              <span>{c.label}</span>
              <span>{i === 0 ? 'Tasks start here' : i === total - 1 ? 'Counts as done' : 'In progress'}</span>
            </li>
          );
        })}
      </ol>
    );
  }

  const rename = (key, label) => onChange(columns.map((c) => (c.key === key ? { ...c, label } : c)));
  const moveTo = (from, to) => {
    if (to < 1 || to > total - 2 || from === to) return;
    const next = columns.slice(); const [c] = next.splice(from, 1); next.splice(to, 0, c);
    onChange(next);
    setSaid(`${c.label || 'Column'} moved to ${to + 1} of ${total}`);
  };
  const add = () => {
    if (atMax || disabled) return;
    const fresh = { key: `new-${++uid}`, label: '' };
    const next = columns.slice(); next.splice(total - 1, 0, fresh);
    onChange(next); setFocusKey({ key: fresh.key }); setSaid(`Column added at ${total} of ${total + 1}`);
  };
  const remove = (i) => {
    const c = columns[i];
    if (atMin || disabled || (mode === 'settings' && c.taskCount > 0)) return;
    onChange(columns.filter((_, j) => j !== i));
    setFocusKey({ key: columns[Math.min(i + 1, total - 1)].key }); setSaid(`${c.label || 'Column'} removed`);
  };
  const onDragOver = (i) => (e) => {
    if (!dragKey || i === 0 || i === total - 1) return;
    e.preventDefault();
    const box = e.currentTarget.getBoundingClientRect();
    setDropAt({ key: columns[i].key, where: e.clientY < box.top + box.height / 2 ? 'before' : 'after' });
  };
  const onDrop = (e) => {
    e.preventDefault();
    if (!dragKey || !dropAt) return;
    const from = columns.findIndex((c) => c.key === dragKey);
    let to = columns.findIndex((c) => c.key === dropAt.key) + (dropAt.where === 'after' ? 1 : 0);
    if (from < to) to -= 1;
    moveTo(from, to); setDragKey(null); setDropAt(null);
  };

  return (
    <div className="gt-column-editor">
      <p className="gt-column-editor__help">
        Top to bottom here is left to right on the board.
        <InfoPopover label="What the columns mean" title="What a column's place means"
          body="Tasks start in the first column. Only the last column counts as done. Every column between them counts as in progress, whatever you call it." />
      </p>
      <ol className="gt-column-editor__list" ref={listRef} onDrop={onDrop} aria-label="Board columns, in order">
        {columns.map((c, i) => {
          const anchored = i === 0 || i === total - 1;
          const used = mode === 'settings' && c.taskCount > 0;
          const name = c.label.trim() || `column ${i + 1}`;
          const removeOff = atMin ? `A board needs at least ${limits.min} columns` : used ? 'Move its tasks to another column first' : null;
          const cls = ['gt-column-editor__row', anchored && 'gt-column-editor__row--anchored', dragKey === c.key && 'gt-column-editor__row--dragging',
            dropAt && dropAt.key === c.key && dragKey !== c.key && `gt-column-editor__row--drop-${dropAt.where}`].filter(Boolean).join(' ');
          return (
            <li key={c.key} className={cls} data-column-key={c.key} onDragOver={onDragOver(i)}>
              {anchored ? (
                <span className="gt-column-editor__anchor" aria-hidden="true"><Icon name={i === 0 ? 'Flag' : 'CircleCheck'} size={16} /></span>
              ) : (
                <span className="gt-column-editor__order">
                  <OrderControls name={name} first={i === 1} last={i === total - 2} busy={disabled}
                    onMove={(dir) => { moveTo(i, dir === 'up' ? i - 1 : i + 1); setFocusKey({ key: c.key, sel: `[data-direction="${dir}"]` }); }}
                    gripProps={{ onDragStart: (e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('application/x-gt-column', c.key); const row = e.currentTarget.closest('li'); if (row) e.dataTransfer.setDragImage(row, 24, 20); setDragKey(c.key); } }} />
                </span>
              )}
              <span className="gt-column-editor__pos" aria-hidden="true">{i + 1}</span>
              <div className="gt-column-editor__field">
                <Input hideLabel label={i === 0 ? 'Name of the first column' : i === total - 1 ? 'Name of the last column' : `Name of column ${i + 1}`}
                  value={c.label} onChange={(e) => rename(c.key, e.target.value)} maxLength={limits.labelMax}
                  showCount={c.label.length >= limits.labelMax - 6} error={errors[c.key]} disabled={disabled} placeholder="Column name" />
              </div>
              {anchored
                ? <span className="gt-column-editor__meaning">{i === 0 ? 'Tasks start here' : 'Counts as done'}</span>
                : used ? <span className="gt-column-editor__count">{c.taskCount} {c.taskCount === 1 ? 'task' : 'tasks'}</span> : <span />}
              {anchored ? null : (
                <span className="gt-column-editor__remove">
                  <IconButton size="sm" variant="ghost" ariaLabel={`Remove ${name}`} tooltip={removeOff || 'Remove column'} tooltipSide="left"
                    aria-disabled={removeOff || disabled ? true : undefined} onClick={() => remove(i)}>
                    <Icon name="X" size={16} aria-hidden="true" />
                  </IconButton>
                </span>
              )}
            </li>
          );
        })}
      </ol>
      <div className="gt-column-editor__bar">
        <Button variant="secondary" size="sm" iconLeft={<Icon name="Plus" size={14} aria-hidden="true" />} onClick={add} disabled={atMax || disabled}>Add column</Button>
        <span className="gt-column-editor__tally">{total} of {limits.max}</span>
        {atMax ? <p className="gt-column-editor__reason">{limits.max} is the most a board can have. Remove a column to add another.</p> : null}
        {atMin ? <p className="gt-column-editor__reason">A board needs at least {limits.min} columns, so none can be removed. Rename them, or add one.</p> : null}
        {inUse ? <p className="gt-column-editor__reason">A column that holds tasks can't be removed. Move its tasks to another column first.</p> : null}
      </div>
      <p className="gt-visually-hidden" aria-live="polite">{said}</p>
      {showPreview ? (
        <div className="gt-column-editor__preview">
          <p className="gt-column-editor__preview-title" id="gt-column-preview">Your board</p>
          <div className="gt-column-editor__preview-strip" tabIndex={0} role="group" aria-labelledby="gt-column-preview">
            {columns.map((c, i) => (
              <div key={c.key} className="gt-column-editor__preview-col"><ColumnHeader label={c.label.trim() || 'Unnamed'} index={i} total={total} /></div>
            ))}
          </div>
          {total > 5 ? <p className="gt-column-editor__preview-note">With {total} columns the board scrolls sideways on most screens.</p> : null}
        </div>
      ) : null}
    </div>
  );
}
