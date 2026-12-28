import { ClipboardList } from 'lucide-react';
import { Button } from '@components/Button/Button';
import { Card } from '@components/Card/Card';
import { Input } from '@components/Input/Input';
import { Table } from '@components/Table/Table';
import { Textarea } from '@components/Textarea/Textarea';
import type { DrawnScene, Guide } from '../../guideTypes';
import { Page } from '../parts/Page';
import { noop, SPOT } from '../parts/stage';
import { TaReviewRow, You } from '../parts/TaReviewRow';
import { sample } from '../sample';

export const guide: Guide = {
  id: 'score-final-review',
  title: 'Score a final review',
  outcome: 'Your scores and notes saved for a team.',
  icon: 'ClipboardCheck',
  open: { to: '/app/ta-review/final-reviews', label: 'Final Reviews' },
  steps: [
    { text: 'Open **Final Reviews** and press **Review** on one of your teams.', scene: 'score-final-review-1' },
    { text: 'Give each student a score from 1 to 5 in every score box.', scene: 'score-final-review-2' },
    { text: 'Fill in **Review notes** too if you are the team\'s Review TA.', scene: 'score-final-review-3' },
    { text: 'Press **Save scores**, or **Save all** if you wrote review notes too.', scene: 'score-final-review-4' },
  ],
};

const PAGE = 'features/app/pages/FinalReviewDetail.tsx';
const DEMO = 'What was shown, what worked, gaps vs. real-world usage…';

/** The Meeting TA's three scores: two students are done, and the last is being scored. */
const SCORES = [
  { product: '4.5', team: '4.0', scrum: '4.2' },
  { product: '4.0', team: '4.5', scrum: '3.8' },
  { product: '', team: '', scrum: '' },
];
const SCORING = 2;
const ROWS = SCORES.map((scores, i) => ({ id: String(i), name: sample.members[i].split(' ')[0], ...scores, marked: i === SCORING }));

const box = (value: string, label: string, marked = false) => (
  <div style={{ width: 56 }} data-spot={marked ? '' : undefined}>
    <Input label={label} hideLabel compact value={value} placeholder="–" onChange={noop} />
  </div>
);

const table = (rows: typeof ROWS) => (
  <Card padded={false}>
    <Table
      dense
      caption="Scores"
      columns={[
        { key: 'name', label: 'Student', rowHeader: true },
        { key: 'product', label: 'Product', render: ({ name, product, marked }) => box(product, `Product for ${name}`, marked) },
        { key: 'team', label: 'Team', render: ({ name, team }) => box(team, `Team for ${name}`) },
        { key: 'scrum', label: 'Scrum', className: 'gt-scene-wide', render: ({ name, scrum }) => box(scrum, `Scrum for ${name}`) },
      ]}
      rows={rows}
    />
  </Card>
);

export const scenes: Record<string, DrawnScene> = {
  'score-final-review-1': {
    place: 'Final Reviews',
    from: 'features/app/pages/FinalReviews.tsx',
    says: ['>Time<', '>Team<', '>Meeting TA<', '(you)', '> Review <ChevronRight'],
    spotlight: { target: SPOT, tag: 'Press', side: 'bottom' },
    draw: () => (
      <Page>
        <TaReviewRow team={sample.team} seat="Meeting TA" markReview><You /></TaReviewRow>
      </Page>
    ),
  },
  'score-final-review-2': {
    place: 'Final Review · Scores',
    from: PAGE,
    says: ['>Scores<', '>Student<', '>Product<', '>Team<', '>Scrum<', 'placeholder="–"'],
    spotlight: { target: `${SPOT} input`, tag: 'Type here', side: 'bottom' },
    draw: () => (
      <Page tight>
        <h4 className="gt-scene-heading">Scores</h4>
        {table(ROWS.slice(1))}
      </Page>
    ),
  },
  'score-final-review-3': {
    place: 'Final Review · Review notes',
    from: 'features/app/pages/finalReviewTemplate.ts',
    says: ["title: 'Scope'", "label: 'Project scope'", "title: 'Demo'", "label: 'Demo walkthrough'", DEMO],
    spotlight: { target: `${SPOT} textarea`, tag: 'Type here', align: 'end' },
    anchor: 'top',
    draw: () => (
      <Page top>
        <Card>
          <div className="gt-scene-stack">
            <div className="gt-scene-row"><ClipboardList size={17} /><span className="gt-scene-heading">Review notes</span></div>
            <h4 className="gt-scene-heading">Scope</h4>
            <div data-spot="">
              <Textarea label="Project scope" rows={2} value="A tide and weather planner for shore walks." onChange={noop} />
            </div>
            <h4 className="gt-scene-heading">Demo</h4>
            <Textarea label="Demo walkthrough" rows={2} value="" placeholder={DEMO} onChange={noop} />
          </div>
        </Card>
      </Page>
    ),
  },
  'score-final-review-4': {
    place: 'Final Review',
    from: PAGE,
    says: ["'Unsaved changes'", "'Save scores'", "'Save all'", '/> Review notes</h3>', '>Student<', '>Product<', '>Team<', '>Scrum<'],
    spotlight: { target: SPOT, tag: 'Press', align: 'end' },
    anchor: 'bottom',
    draw: () => (
      <Page>
        {table(ROWS.slice(0, 2))}
        <div style={{ paddingTop: 20 }}>
          <Card>
            <div className="gt-scene-row gt-scene-row--spread">
              <span className="gt-scene-muted">Unsaved changes</span>
              <Button size="sm" data-spot="">Save scores</Button>
            </div>
          </Card>
        </div>
      </Page>
    ),
  },
};
