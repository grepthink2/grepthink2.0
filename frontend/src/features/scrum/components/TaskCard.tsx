import { Lock, MessageSquare, Repeat } from 'lucide-react';
import type { ApiScrumTask } from '@/lib/api';
import type { MemberMap } from '../scrumTypes';
import type { ProgressUnit } from '../utils/rollups';
import { personOf, UNKNOWN_PERSON } from '../scrumTypes';
import { statusLabel } from '../config/scrumTags';
import { blockedMessage, isBlocked } from '../utils/dependencies';
import { relativeTime } from '../utils/relativeTime';
import { EstimateChip, PointsChip, PRLinkChip, UserPair } from './Chips';
import Fading from './Fading';
import TagBadge from './TagBadge';
import './TaskCard.scss';

interface Props {
  task: ApiScrumTask;
  members: MemberMap;
  /** The board's clock, for how long ago the task moved. */
  now: Date;
  /** Parent story key ("US-3") — the chip next to the task key. */
  storyKey?: string;
  onOpen?: () => void;
  /** On 'hours' a task without hours shows the dashed "– h" chip, and no dashed points chip. @default 'points' */
  progressUnit?: ProgressUnit;
}

/**
 * The draggable unit on the board: key row (with a Blocked chip, the hours, and the points or a dashed
 * "– pts"), title, tags, people, PR, audit line.
 */
export default function TaskCard({ task, members, now, storyKey, onOpen, progressUnit = 'points' }: Props) {
  const hourly = progressUnit === 'hours';
  const reporter = personOf(members, task.reporter_id, UNKNOWN_PERSON);
  const assignee = personOf(members, task.assignee_id);
  return (
    <div
      className={`gt-task${onOpen ? ' gt-task--clickable' : ''}`}
      onClick={onOpen}
      role={onOpen ? 'button' : undefined}
      tabIndex={onOpen ? 0 : undefined}
      onKeyDown={onOpen ? (e) => { if (e.key === 'Enter') onOpen(); } : undefined}
    >
      <div className="gt-task__top">
        <span className="gt-task__key">{task.key}</span>
        {storyKey && <span className="gt-task__story">{storyKey}</span>}
        {/* In To do with an unfinished dependency: it cannot start yet. The title names the blockers. */}
        <Fading open={isBlocked(task)}>
          <span className="gt-task__blocked" title={blockedMessage(task)}>
            <Lock size={10} aria-hidden="true" />
            Blocked
          </span>
        </Fading>
        <span className="gt-task__meta">
          {task.estimate_hours != null
            ? <EstimateChip estimate={`${task.estimate_hours}h`} />
            : hourly && <EstimateChip missing />}
          {/* A task without points keeps its sprint's burnup in hours: say so on the card. On a board
              that counts hours, points are only for planning: no nudge. */}
          {task.points != null
            ? <PointsChip points={task.points} size="sm" />
            : !hourly && <PointsChip missing size="sm" />}
        </span>
      </div>

      <p className="gt-task__title">{task.title}</p>

      {task.tags.length > 0 && (
        <div className="gt-task__tags">
          {task.tags.map((t) => <TagBadge key={t} tag={t} />)}
        </div>
      )}

      <div className="gt-task__foot">
        <UserPair reporter={reporter} assignee={assignee} />
        <span className="gt-task__foot-right">
          {task.comment_count > 0 && (
            <span className="gt-task__comments" title={`${task.comment_count} comments`}>
              <MessageSquare size={11} aria-hidden="true" />
              {task.comment_count}
            </span>
          )}
          {task.pr_url && (
            <PRLinkChip prUrl={task.pr_url} provider={task.pr_provider} state={task.pr_state} />
          )}
        </span>
      </div>

      {task.moved_at && (
        <div className="gt-task__audit" title="Last move">
          <Repeat size={10} aria-hidden="true" />
          {statusLabel(task.status)}
          {' · '}{task.moved_by_name ?? UNKNOWN_PERSON}{' · '}{relativeTime(task.moved_at, now)}
        </div>
      )}
    </div>
  );
}
