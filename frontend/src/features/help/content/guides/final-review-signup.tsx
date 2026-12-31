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
    { text: 'Open **Final Reviews**, under **TA Duties** in the sidebar.', scene: 'final-review-signup-1' },
    { text: 'Once sign-ups open, press **Sign up to review** on a team with a time.', scene: 'final-review-signup-2' },
    { text: 'Press **Release** if you can\'t make it: the place opens again.', scene: 'final-review-signup-3' },
  ],
};

const PAGE = 'features/app/pages/FinalReviews.tsx';
/** Another TA's team: a team's own Meeting TA can't be its Review TA. */
const team = sample.project.name;

export const scenes: Record<string, DrawnScene> = {
  'final-review-signup-1': {
    place: 'Sidebar',
    from: 'features/app/config/sidebar.ts',
    says: ["title: 'TA Duties'", 'TA Meetings', 'TSRs', 'Final Reviews', "title: 'Team'", "title: 'Coursework'"],
    spotlight: { target: SPOT, tag: 'Press', side: 'beside' },
    draw: () => <SidebarScene role="ta" from="TA Duties" to="Coursework" mark="Final Reviews" />,
  },
  'final-review-signup-2': {
    place: 'Final Reviews',
    from: PAGE,
    says: ['>Time<', '>Team<', '>Review TA<', 'handleSignUp(team.project_id)} > Sign up to review </button>', '> Review <ChevronRight'],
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
