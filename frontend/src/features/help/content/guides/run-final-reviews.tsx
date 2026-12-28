import { CalendarCheck, ChevronRight } from 'lucide-react';
import { Button } from '@components/Button/Button';
import { Card } from '@components/Card/Card';
import { Input } from '@components/Input/Input';
import { Select } from '@components/Select/Select';
import type { DrawnScene, Guide } from '../../guideTypes';
import { Page } from '../parts/Page';
import { ReviewZoomRoom } from '../parts/ReviewZoomRoom';
import { noop, SPOT } from '../parts/stage';
import { sample } from '../sample';

export const guide: Guide = {
  id: 'run-final-reviews',
  title: 'Run final reviews',
  outcome: 'Sign-ups open and every team with a Review TA.',
  icon: 'ClipboardCheck',
  open: { to: '/app/ta-review/final-reviews', label: 'Final Reviews' },
  steps: [
    { text: 'Open **Final Reviews** and press **Set Zoom room**.', scene: 'run-final-reviews-1' },
    { text: 'Paste the Zoom link every review will use, then press **Save**.', scene: 'run-final-reviews-2' },
    { text: 'Press **Open sign-ups** so TAs can sign up for teams with a slot.', scene: 'run-final-reviews-3' },
    { text: 'Choose a **Review TA** for each team that has none.', scene: 'run-final-reviews-4' },
  ],
};

const { ta, team, meeting, project } = sample;
const PAGE = 'features/app/pages/FinalReviews.tsx';

const TITLE = (
  <div className="gt-scene-row">
    <CalendarCheck size={20} />
    <span className="gt-scene-heading">Final Reviews</span>
  </div>
);

export const scenes: Record<string, DrawnScene> = {
  'run-final-reviews-1': {
    place: 'Final Reviews',
    from: PAGE,
    says: ['Final Reviews', 'Shared Zoom room', 'Not set yet — all reviews use one shared room.', "'Set Zoom room'"],
    spotlight: { target: SPOT, tag: 'Press', side: 'beside' },
    draw: () => (
      <Page>
        {TITLE}
        <ReviewZoomRoom>
          <div className="gt-scene-muted" style={{ whiteSpace: 'normal' }}>Not set yet — all reviews use one shared room.</div>
          <div className="gt-scene-row"><Button size="sm" variant="outline" data-spot="">Set Zoom room</Button></div>
        </ReviewZoomRoom>
      </Page>
    ),
  },
  'run-final-reviews-2': {
    place: 'Final Reviews',
    from: PAGE,
    says: ['Final Reviews', 'Shared Zoom room', 'Save </button>', 'Cancel </button>'],
    spotlight: { target: SPOT, tag: 'Press', side: 'bottom' },
    draw: () => (
      <Page>
        {TITLE}
        <ReviewZoomRoom>
          <Input label="Shared Zoom room" hideLabel compact value={meeting.url} onChange={noop} />
          <div className="gt-scene-row" style={{ paddingBottom: 16 }}>
            <Button size="sm" data-spot="">Save</Button>
            <Button size="sm" variant="outline">Cancel</Button>
          </div>
        </ReviewZoomRoom>
      </Page>
    ),
  },
  'run-final-reviews-3': {
    place: 'Final Reviews',
    from: PAGE,
    says: ['Final Reviews', "'Sign-ups closed'", ": 'Open sign-ups'}", 'Shared Zoom room', "'Edit'"],
    spotlight: { target: SPOT, tag: 'Press', side: 'top', align: 'end' },
    draw: () => (
      <Page>
        <div className="gt-scene-row gt-scene-row--spread">
          <div className="gt-scene-wide">{TITLE}</div>
          <div className="gt-scene-row">
            <span className="gt-scene-muted">Sign-ups closed</span>
            <Button size="sm" variant="outline" data-spot="">Open sign-ups</Button>
          </div>
        </div>
        <ReviewZoomRoom>
          <div className="gt-scene-row gt-scene-row--spread">
            <span className="gt-scene-muted">{meeting.url}</span>
            <span className="gt-scene-wide"><Button size="sm" variant="outline">Edit</Button></span>
          </div>
        </ReviewZoomRoom>
      </Page>
    ),
  },
  'run-final-reviews-4': {
    place: 'Final Reviews',
    from: PAGE,
    says: ['Unscheduled', '>Team</span>', '>Meeting TA</span>', '>Review TA</span>', '<option value="">Open</option>', 'Review <ChevronRight'],
    spotlight: { target: `${SPOT} select`, tag: 'Pick one', side: 'bottom', align: 'end' },
    draw: () => (
      <Page>
        <div className="gt-scene-heading">Unscheduled</div>
        {[project.name, team].map((name) => (
          <Card key={name} className={name === team ? undefined : 'gt-scene-wide'}>
            <div className="gt-scene-row" style={{ alignItems: 'flex-end', gap: 16 }}>
              <div>
                <div className="gt-scene-caps">Team</div>
                <div className="gt-scene-name">{name}</div>
              </div>
              <div className="gt-scene-wide">
                <div className="gt-scene-caps">Meeting TA</div>
                <div className="gt-scene-name">{ta}</div>
              </div>
              <div className="gt-scene-grow" data-spot={name === team ? '' : undefined}>
                <div className="gt-scene-caps" style={{ marginBottom: 8 }}>Review TA</div>
                <Select label="Review TA" hideLabel compact value="" onChange={noop} options={[{ value: '', label: 'Open' }]} />
              </div>
              <span className="gt-scene-wide"><Button size="sm" variant="outline" iconRight={<ChevronRight size={15} />}>Review</Button></span>
            </div>
          </Card>
        ))}
      </Page>
    ),
  },
};
