import { useCallback, useEffect, useRef, useState } from 'react';
import { settled } from '@components/hooks/motion';
import type { ApiScrumTask } from '@/lib/api';
import { useNow } from '@/lib/useNow';
import { useGlobalDragEnd } from '@features/app/components/Project/Assign/useGlobalDragEnd';
import { BOARD_COLUMNS, statusLabel } from '../config/scrumTags';
import type { BoardStatus } from '../config/scrumTags';
import { useBoardOrder } from '../hooks/useBoardOrder';
import { columnHours, columnPoints, tasksIn, type ProgressUnit } from '../utils/rollups';
import type { MemberMap } from '../scrumTypes';
import TaskCard from './TaskCard';

interface Props {
  tasks: ApiScrumTask[];
  members: MemberMap;
  /** story_id -> story key, for the parent chip on each card. */
  storyKeys: Record<string, string>;
  /** Staff read the board but never move cards. */
  canWrite?: boolean;
  onMove?: (taskId: string, to: BoardStatus) => void;
  onOpenTask?: (task: ApiScrumTask) => void;
  /** What the column headers total: points ("5 pts") or estimated hours ("8h"). @default 'points' */
  progressUnit?: ProgressUnit;
  /** The task the person on this page just moved: it settles last, ringed. @default null */
  moved?: string | null;
  /** A dialog is over the board. A task moved under it takes its place at once, ringed until the dialog has left. @default false */
  covered?: boolean;
  /** Names the tasks on show (the sprint, the story filter): with another, the cards swap at once. */
  listKey?: string;
}

/**
 * The three fixed columns with HTML5 drag & drop — the same mechanic the
 * Assign board uses (bare id on `text/plain`, modifier classes for state).
 *
 * Dragging is mouse-only by nature; the keyboard/AT path is the Status
 * select in the task editor, which every card opens with Enter.
 */
export default function ScrumBoard({
  tasks, members, storyKeys, canWrite = true, onMove, onOpenTask, progressUnit = 'points',
  moved = null, covered = false, listKey,
}: Props) {
  const boardRef = useRef<HTMLDivElement>(null);
  const now = useNow();
  const columns = BOARD_COLUMNS.map((col) => ({ col, colTasks: tasksIn(tasks, col.id) }));
  // One root around the three columns: a card that changes column is a new element with the same id.
  const order = columns.map(({ colTasks }) => colTasks.map((t) => t.id).join(' ')).join('|');
  useBoardOrder(boardRef, { order, moved, covered, listKey });

  /** The task moved under a dialog. */
  const [ringed, setRinged] = useState<string | null>(null);
  const [lastOrder, setLastOrder] = useState(order);
  if (order !== lastOrder) {
    setLastOrder(order);
    if (!covered) setRinged(null);
    else if (moved) setRinged(moved);
  }
  useEffect(() => {
    if (covered || !ringed) return undefined;
    let current = true;
    const leaving = document.querySelector('[role="dialog"][inert]');
    void (leaving ? settled(leaving) : Promise.resolve()).then(() => {
      if (current) setRinged(null);
    });
    return () => { current = false; };
  }, [covered, ringed]);

  const [overCol, setOverCol] = useState<BoardStatus | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);

  /** `dragend` always fires on the source, so transient state can never stick. */
  const clearDrag = useCallback(() => {
    setOverCol(null);
    setDragId(null);
  }, []);
  useGlobalDragEnd(clearDrag);

  const handleDrop = (col: BoardStatus) => (e: React.DragEvent) => {
    e.preventDefault();
    const id = e.dataTransfer.getData('text/plain') || dragId;
    clearDrag();
    if (!id) return;
    const task = tasks.find((t) => t.id === id);
    if (task && task.status !== col) onMove?.(id, col);
  };

  return (
    <div className="gt-board" ref={boardRef}>
      {columns.map(({ col, colTasks }) => {
        const isOver = canWrite && overCol === col.id;
        return (
          <section
            key={col.id}
            className={`gt-board__col gt-board__col--${col.id}${isOver ? ' gt-board__col--over' : ''}`}
            aria-label={`${col.label} column`}
            onDragOver={canWrite ? (e) => { e.preventDefault(); setOverCol(col.id); } : undefined}
            onDragLeave={canWrite ? (e) => {
              // Ignore moves between children — only a real exit clears the highlight.
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOverCol(null);
            } : undefined}
            onDrop={canWrite ? handleDrop(col.id) : undefined}
          >
            <header className="gt-board__head">
              <span className={`gt-board__dot gt-board__dot--${col.id}`} aria-hidden="true" />
              <span className="gt-board__label">{col.label}</span>
              <span className="gt-board__count">{colTasks.length}</span>
              <span className="gt-board__pts">
                {progressUnit === 'hours' ? `${columnHours(tasks, col.id)}h` : `${columnPoints(tasks, col.id)} pts`}
              </span>
            </header>

            <div className="gt-board__cards">
              {colTasks.map((t) => (
                <div
                  key={t.id}
                  data-reorder-id={t.id}
                  draggable={canWrite}
                  className={['gt-board__drag', dragId === t.id && 'gt-board__drag--ghost', ringed === t.id && 'gt-board__drag--moved']
                    .filter(Boolean).join(' ')}
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/plain', t.id);
                    e.dataTransfer.effectAllowed = 'move';
                    setDragId(t.id);
                  }}
                  onDragEnd={clearDrag}
                >
                  <TaskCard
                    task={t}
                    members={members}
                    now={now}
                    storyKey={storyKeys[t.story_id]}
                    onOpen={onOpenTask ? () => onOpenTask(t) : undefined}
                    progressUnit={progressUnit}
                  />
                </div>
              ))}

              {colTasks.length === 0 && (
                <div className="gt-board__empty">
                  {canWrite ? `Drop tasks here` : `Nothing in ${statusLabel(col.id)}`}
                </div>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
