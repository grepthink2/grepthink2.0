import { Button } from '@components/Button/Button';
import type { DrawnScene, Guide } from '../../guideTypes';
import { Page } from '../parts/Page';
import { SidebarScene } from '../parts/SidebarScene';
import { SPOT } from '../parts/stage';
import { TaReviewRow, You } from '../parts/TaReviewRow';
import { sample } from '../sample';

export const guide: Guide = {
  id: 'final-review-signup',
  title: 'Join a final review',
  outcome: 'A team\'s final review with you as its Review TA.',
  icon: 'ClipboardCheck',
  open: { to: '/app/ta-review/final-reviews', label: 'Final Reviews' },
  steps: [
    { text: 'Open **Final Reviews** under TA Review in the sidebar.', scene: 'final-review-signup-1' },
    { text: 'Find a team with a time and press **Sign up to review**.', scene: 'final-review-signup-2' },
    { text: 'Press **Release** if you can\'t make it, so another TA can.', scene: 'final-review-signup-3' },
  ],
};

const PAGE = 'features/app/pages/FinalReviews.tsx';
/** Another TA's team: a team's own Meeting TA can't be its Review TA. */
const team = sample.project.name;

export const scenes: Record<string, DrawnScene> = {
  'final-review-signup-1': {
    place: 'Sidebar',
    from: 'features/app/config/sidebar.ts',
    says: ['TA Review', 'TSRs', 'Final Reviews'],
    spotlight: { target: SPOT, tag: 'Press', side: 'beside' },
    anchor: 'bottom',
    draw: () => <SidebarScene role="ta" from="Class" to="TA Review" mark="Final Reviews" />,
  },
  'final-review-signup-2': {
    place: 'Final Reviews',
    from: PAGE,
    says: ['>Time<', '>Team<', '>Review TA<', 'Sign up to review', '> Review <ChevronRight'],
    spotlight: { target: SPOT, tag: 'Press', side: 'beside' },
    draw: () => (
      <Page>
        <TaReviewRow team={team} seat="Review TA"><Button size="sm" data-spot="">Sign up to review</Button></TaReviewRow>
      </Page>
    ),
  },
  'final-review-signup-3': {
    place: 'Final Reviews',
    from: PAGE,
    says: ['>Time<', '>Team<', '>Review TA<', '(you)', '> Release <', '> Review <ChevronRight'],
    spotlight: { target: SPOT, tag: 'Press', side: 'beside' },
    draw: () => (
      <Page>
        <TaReviewRow team={team} seat="Review TA">
          <You />
          <Button size="sm" variant="danger-ghost" data-spot="">Release</Button>
        </TaReviewRow>
      </Page>
    ),
  },
};
