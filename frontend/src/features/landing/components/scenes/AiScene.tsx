import { ReportCheckCard, type ReportCheckRow } from '@features/app/components/Assistant/ReportCheckCard';
import StageCard from '../spotlights/StageCard';
import './AiScene.scss';

const PLANNED = ['CSV export', 'Column picker'];

const SHIPPED = [
  { title: 'CSV export' },
  { title: 'Column picker', gap: 'not built' },
  { title: 'Excel export', gap: 'not planned' },
];

const POLICY = [
  { rule: 'Agents may fill the board', on: true },
  { rule: 'Show where agents helped', on: true },
  { rule: 'Plan-versus-shipped questions', on: true },
  { rule: 'Assistant proposals', on: false },
];

const REPORT_ROWS: ReportCheckRow[] = [
  { text: '4 reports match closed work' },
  { kind: 'review', text: 'Alex: reports 35%, closed 1 of 6 tasks' },
];

/** Three planned things, drawn with sample data. The switches are pictures, not controls. */
export default function AiScene() {
  return (
    <>
      <StageCard className="ai-plan-card" order={0}>
        <div className="stage-card__head">
          <span className="stage-card__title">A task, planned and shipped</span>
        </div>
        <div className="ai-plan">
          <div>
            <span className="ai-plan__label">Planned</span>
            {PLANNED.map((title) => (
              <span key={title} className="ai-plan__item">{title}</span>
            ))}
          </div>
          <div>
            <span className="ai-plan__label">Shipped</span>
            {SHIPPED.map(({ title, gap }) => (
              <span key={title} className={`ai-plan__item${gap ? ' ai-plan__item--gap' : ''}`}>
                {title}
                {gap && <span className="stage-pill stage-pill--amber">{gap}</span>}
              </span>
            ))}
          </div>
        </div>
        <div className="ai-plan__foot">
          <b>Answers for it: Jordan Lee</b>
          <span>An agent helped on 3 of 5 commits</span>
        </div>
      </StageCard>

      <StageCard className="ai-policy-card" order={1}>
        <span className="stage-card__title">Class AI policy</span>
        <span className="ai-policy__by">Set by the instructor</span>
        {POLICY.map(({ rule, on }) => (
          <span key={rule} className="ai-policy__row">
            {rule}
            <span className={`ai-policy__switch${on ? ' ai-policy__switch--on' : ''}`} />
          </span>
        ))}
      </StageCard>

      <StageCard className="ai-report-card" order={2}>
        <ReportCheckCard surface="landing" project="ShoeShopper" rows={REPORT_ROWS} />
      </StageCard>
    </>
  );
}
