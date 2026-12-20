import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Skeleton } from '@/components/Skeleton/Skeleton';
import { api } from '@/lib/api';
import type { ApiScrumSummary } from '@/lib/api';
import { ApiError } from '@/lib/api/client';
import SprintStatusPill from '@features/scrum/components/SprintStatusPill';
import { percentDone, sprintDates } from '@features/scrum/utils/sprints';
import './SprintProgressCard.scss';

type LoadStatus = 'loading' | 'ready' | 'forbidden' | 'error';

interface SprintProgressCardProps {
  projectId: string;
  /** Rides in the board link's state, so the board's back link can name the project. */
  projectName?: string;
}

/**
 * The project page's sprint card: task counts and progress for the sprint the board opens on,
 * the backlog size, and links to the board and to the team's documents (the board's Documents tab). It reads the board summary, which answers 403 to
 * anyone outside the team and the class staff, as the board does, but records no board view.
 */
export default function SprintProgressCard({ projectId, projectName }: SprintProgressCardProps) {
  const headingId = useId();
  const [summary, setSummary] = useState<ApiScrumSummary | null>(null);
  const [status, setStatus] = useState<LoadStatus>('loading');

  // Another project starts over from the skeleton. Reset during render (react.dev, "adjusting
  // state when a prop changes"), not in the load effect, so that effect never sets state synchronously.
  const [summaryFor, setSummaryFor] = useState(projectId);
  if (summaryFor !== projectId) {
    setSummaryFor(projectId);
    setSummary(null);
    setStatus('loading');
  }

  // Only the newest request may commit, so a slow answer for the previous project is dropped.
  const requestSeq = useRef(0);
  useEffect(() => {
    const seq = ++requestSeq.current;
    // A promise chain: react-hooks/set-state-in-effect accepts setState in its callbacks.
    api
      .getScrumSummary(projectId)
      .then((next) => {
        if (seq !== requestSeq.current) return;
        setSummary(next);
        setStatus('ready');
      })
      .catch((err: unknown) => {
        if (seq !== requestSeq.current) return;
        setStatus(err instanceof ApiError && err.status === 403 ? 'forbidden' : 'error');
      });
  }, [projectId]);

  // The board, and the team's documents on its Documents tab.
  const boardLink = (
    <p className="sprint-progress__links">
      <Link
        to={`/app/projects/${projectId}/board`}
        state={projectName ? { projectName } : undefined}
        className="sprint-progress__link"
      >
        Open board <ArrowRight size={14} aria-hidden="true" />
      </Link>
      <Link
        to={`/app/projects/${projectId}/board?view=documents`}
        state={projectName ? { projectName } : undefined}
        className="sprint-progress__link"
      >
        Documents <ArrowRight size={14} aria-hidden="true" />
      </Link>
    </p>
  );

  let body: ReactNode = null;
  if (status === 'loading') {
    // The link needs no data, and this card is the page's only way to the board, so a slow
    // request must not hide it.
    body = (
      <>
        <div className="sprint-progress__skeleton">
          <Skeleton height={14} width="60%" />
          <Skeleton height={14} width="100%" />
          <Skeleton height={14} width="40%" />
        </div>
        {boardLink}
      </>
    );
  } else if (status === 'forbidden') {
    body = <p className="sprint-progress__note">Only the team and class staff can see the board.</p>;
  } else if (status === 'error') {
    body = (
      <>
        <p className="sprint-progress__note">Couldn’t load the board.</p>
        {boardLink}
      </>
    );
  } else if (summary) {
    const { sprint, counts, backlog_stories: backlogStories } = summary;
    const total = counts.todo + counts.in_progress + counts.done;
    // An hours project fills the bar by the estimated hours of done tasks; a summary without a unit
    // (an older backend) is a points project, whose bar counts tasks.
    const hourly = summary.progress_unit === 'hours';
    const hoursDone = summary.hours_done ?? 0;
    const hoursTotal = summary.hours_total ?? 0;
    const percent = hourly ? percentDone(hoursDone, hoursTotal) : percentDone(counts.done, total);
    body = sprint ? (
      <>
        <p className="sprint-progress__sprint">
          <span className="sprint-progress__sprint-name">{sprint.name}</span>
          <span className="sprint-progress__dates"> · {sprintDates(sprint)}</span>{' '}
          <SprintStatusPill status={sprint.status} />
        </p>
        <dl className="sprint-progress__counts">
          <div className="sprint-progress__count">
            <dt>To do</dt>
            <dd>{counts.todo}</dd>
          </div>
          <div className="sprint-progress__count">
            <dt>In progress</dt>
            <dd>{counts.in_progress}</dd>
          </div>
          <div className="sprint-progress__count">
            <dt>Done</dt>
            <dd className="sprint-progress__value--done">{counts.done}</dd>
          </div>
        </dl>
        <div
          className="sprint-progress__bar"
          role="progressbar"
          aria-label={hourly ? 'Hours done' : 'Tasks done'}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-valuetext={hourly ? `${hoursDone} of ${hoursTotal} hours` : undefined}
        >
          <div className="sprint-progress__bar-fill" style={{ width: `${percent}%` }} />
        </div>
        {hourly && total > 0 && hoursTotal === 0 && (
          <p className="sprint-progress__estimates">No estimates yet</p>
        )}
        <p className="sprint-progress__backlog">
          {`${backlogStories} ${backlogStories === 1 ? 'story' : 'stories'} in the backlog`}
        </p>
        {boardLink}
      </>
    ) : (
      <>
        <p className="sprint-progress__note">No sprints yet</p>
        {boardLink}
      </>
    );
  }

  return (
    <section
      className="project-view__card sprint-progress"
      aria-labelledby={headingId}
      aria-busy={status === 'loading'}
    >
      <h3 id={headingId} className="sprint-progress__title">Sprint progress</h3>
      {body}
    </section>
  );
}
