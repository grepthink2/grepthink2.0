import { countOf, submissionsSummary, type TsrStats, type TsrTotals } from './submissionStats';

interface TsrSubmissionsProps {
  stats: TsrStats;
  /** The header's totals; a row whose own totals differ prints them. */
  totals: TsrTotals | null;
}

/**
 * A TSR's submissions cell: complete and partial teams, a bar split into complete, partial and no
 * submissions (each as wide as its share of the counted teams), and the students who submitted.
 * Styled by AssignmentList.scss.
 */
export default function TsrSubmissions({ stats, totals }: TsrSubmissionsProps) {
  const none = Math.max(0, stats.teamsTotal - stats.teamsComplete - stats.teamsPartial);
  const parts: Array<['complete' | 'partial' | 'none', number]> = [
    ['complete', stats.teamsComplete],
    ['partial', stats.teamsPartial],
    ['none', none],
  ];
  const bar = (
    <div className="tsr-submissions__bar" role="img" aria-label={submissionsSummary(stats)}>
      {parts.map(([kind, count]) =>
        count > 0 ? (
          <span
            key={kind}
            className={`tsr-submissions__segment tsr-submissions__segment--${kind}`}
            style={{ flexGrow: count }}
          />
        ) : null,
      )}
    </div>
  );

  if (stats.studentsSubmitted === 0) {
    return (
      <div className="tsr-submissions">
        <span className="tsr-submissions__counts">No submissions yet</span>
        {bar}
      </div>
    );
  }

  const ownTeams = totals === null || stats.teamsTotal !== totals.teams;
  const ownStudents = totals === null || stats.studentsTotal !== totals.students;
  const pct = stats.studentsTotal > 0 ? Math.round((stats.studentsSubmitted / stats.studentsTotal) * 100) : 0;

  return (
    <div className="tsr-submissions">
      <span className="tsr-submissions__counts">
        <span className="tsr-submissions__count">
          <span aria-hidden="true" className="tsr-submissions__swatch tsr-submissions__swatch--complete" />
          {stats.teamsComplete} complete
        </span>
        <span className="tsr-submissions__count">
          <span aria-hidden="true" className="tsr-submissions__swatch tsr-submissions__swatch--partial" />
          {stats.teamsPartial} partial
        </span>
        {ownTeams && <span className="tsr-submissions__of">of {countOf(stats.teamsTotal, 'team')}</span>}
      </span>
      {bar}
      <span className="tsr-submissions__students">
        {ownStudents
          ? `${stats.studentsSubmitted} of ${countOf(stats.studentsTotal, 'student')}`
          : countOf(stats.studentsSubmitted, 'student')}{' '}
        <span className="submissions__pct">({pct}%)</span>
      </span>
    </div>
  );
}
