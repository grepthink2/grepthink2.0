import { ChevronDown, ChevronRight } from 'lucide-react';
import { Button } from '@components/Button/Button';
import { Card } from '@components/Card/Card';
import { DatePickerField } from '@components/DatePickerField/DatePickerField';
import { Modal } from '@components/Modal/Modal';
import type { DrawnScene, Guide } from '../../guideTypes';
import { Page } from '../parts/Page';
import { dialog, noop, SPOT } from '../parts/stage';
import { sample } from '../sample';

export const guide: Guide = {
  id: 'late-submissions-ta',
  title: 'Accept late submissions',
  outcome: 'A TSR that takes submissions after its deadline.',
  icon: 'ClipboardList',
  open: { to: '/app/ta-review', label: 'TSRs' },
  steps: [
    { text: 'Open **TSRs**, then open the TSR that students missed.', scene: 'late-submissions-ta-1' },
    { text: 'Press **Accept late submissions…**, which shows if your instructor allows it.', scene: 'late-submissions-ta-2' },
    { text: 'Set **Accept late submissions until**, which is for the whole class.', scene: 'late-submissions-ta-3' },
    { text: 'Press **Save**, and the TSR takes submissions until then.', scene: 'late-submissions-ta-4' },
  ],
};

const FORM = 'features/app/components/TAReview/LateWindowModal.tsx';
const TITLE = 'TSR 1';
const missing = sample.members[3];

/** The late TSR's header in the team's list. */
const head = (open: boolean, marked = false) => (
  <div className="gt-scene-row gt-scene-row--wrap" data-spot={marked ? '' : undefined}>
    {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
    <span className="gt-scene-name">{TITLE}</span>
    <span className="gt-scene-muted">Due Jan 20</span>
    <span className="gt-scene-muted">{sample.members.length - 1} of {sample.members.length} submitted</span>
    <span className="gt-scene-muted gt-scene-wide">Missing: {missing}</span>
  </div>
);

const form = (marked: 'field' | 'save') => (
  <Modal
    {...dialog}
    size="sm"
    title="Accept late submissions"
    subtitle={TITLE}
    footer={<><Button variant="outline">Cancel</Button><Button data-spot={marked === 'save' ? '' : undefined}>Save</Button></>}
  >
    <div data-spot={marked === 'field' ? '' : undefined}>
      <DatePickerField label="Accept late submissions until" showTime value="2027-01-22 17:00" onChange={noop} />
    </div>
  </Modal>
);

const SAYS = ['title="Accept late submissions"', 'label="Accept late submissions until"', '>Cancel<', '> Save </Button>'];

export const scenes: Record<string, DrawnScene> = {
  'late-submissions-ta-1': {
    place: 'TA Review',
    from: 'features/app/components/TSRS/viewer/TsrSection.tsx',
    says: ['>Due {', 'submitted</span>', '>Missing: {'],
    spotlight: { target: SPOT, tag: 'Open one', side: 'bottom' },
    draw: () => (
      <Page>
        <h4 className="gt-scene-heading">{sample.team}</h4>
        <Card>
          <div className="gt-scene-row gt-scene-row--wrap">
            <ChevronRight size={16} />
            <span className="gt-scene-name">TSR 2</span>
            <span className="gt-scene-muted">Due Jan 27</span>
            <span className="gt-scene-muted">{sample.members.length} of {sample.members.length} submitted</span>
          </div>
        </Card>
        <Card>{head(false, true)}</Card>
      </Page>
    ),
  },
  'late-submissions-ta-2': {
    place: 'TA Review',
    from: 'features/app/pages/TAReview.tsx',
    says: ['Deadline {', 'No late window', 'Accept late submissions…'],
    spotlight: { target: SPOT, tag: 'Press', side: 'beside' },
    draw: () => (
      <Page>
        <Card>
          <div className="gt-scene-stack">
            {head(true)}
            <div className="gt-scene-muted" style={{ whiteSpace: 'normal' }}>Deadline Jan 20, 2027 at 11:59 PM · No late window</div>
            <div className="gt-scene-row" style={{ marginTop: 16 }}><Button size="sm" variant="outline" data-spot="">Accept late submissions…</Button></div>
          </div>
        </Card>
      </Page>
    ),
  },
  'late-submissions-ta-3': {
    place: 'Accept late submissions',
    from: FORM,
    says: SAYS,
    spotlight: { target: `${SPOT} button`, tag: 'Set this', side: 'bottom' },
    draw: () => form('field'),
  },
  'late-submissions-ta-4': {
    place: 'Accept late submissions',
    from: FORM,
    says: SAYS,
    spotlight: { target: SPOT, tag: 'Press', align: 'end' },
    anchor: 'bottom',
    draw: () => form('save'),
  },
};
