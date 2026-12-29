import { BookOpen } from 'lucide-react';
import { Button } from '@components/Button/Button';
import { DatePickerField } from '@components/DatePickerField/DatePickerField';
import { Input } from '@components/Input/Input';
import { Modal } from '@components/Modal/Modal';
import { RadioGroup } from '@components/RadioGroup/RadioGroup';
import { Tabs } from '@components/Tabs/Tabs';
import type { DrawnScene, Guide } from '../../guideTypes';
import { Page } from '../parts/Page';
import { dialog, noop, SPOT } from '../parts/stage';

export const guide: Guide = {
  id: 'create-tsr',
  title: 'Create a TSR',
  outcome: 'A weekly TSR your students can fill in.',
  icon: 'Blocks',
  open: { to: '/app/modules', label: 'Modules' },
  steps: [
    { text: 'Open **Modules** and press **Add Assignment**.', scene: 'create-tsr-1' },
    { text: 'Choose the **Team Status Report** template.', scene: 'create-tsr-2' },
    { text: 'Name it, then set when it opens and when it is due.', scene: 'create-tsr-3' },
    { text: 'Choose **Published**, then press **Create Assignment**.', scene: 'create-tsr-4' },
  ],
};

const FORM = 'features/app/components/Modules/CreateAssignmentModal.tsx';
const TEMPLATES = ['Team Status Report', 'Project Interest Form', 'Post Feedback', 'Custom form'];
const DRAFT = 'Saved but not visible to students';
const PUBLISHED = 'Live for students once the open date passes';

export const scenes: Record<string, DrawnScene> = {
  'create-tsr-1': {
    place: 'Modules',
    from: 'features/app/components/Modules/AddAssignmentButton.tsx',
    says: ['Add Assignment'],
    spotlight: { target: SPOT, tag: 'Press', side: 'bottom' },
    draw: () => (
      <Page>
        <Tabs
          ariaLabel="Modules"
          value="assignments"
          onChange={noop}
          tabs={[{ value: 'assignments', label: 'Assignments' }, { value: 'teams', label: 'TSRs by team' }]}
        />
        <div className="gt-scene-row"><Button data-spot="" iconLeft={<BookOpen size={16} />}>Add Assignment</Button></div>
      </Page>
    ),
  },
  'create-tsr-2': {
    place: 'Create Assignment',
    from: FORM,
    says: ['Create Assignment', 'Select Template', ...TEMPLATES],
    spotlight: { target: SPOT, tag: 'Pick this', align: 'end' },
    anchor: 'top',
    draw: () => (
      <Modal {...dialog} title="Create Assignment">
        <div className="gt-scene-stack">
          <h4 className="gt-scene-heading">Select Template</h4>
          <div className="gt-scene-row" style={{ flexWrap: 'wrap', paddingTop: 20 }}>
            {TEMPLATES.map((template, i) => (
              <Button key={template} variant={i === 0 ? 'primary' : 'outline'} data-spot={i === 0 ? '' : undefined}>{template}</Button>
            ))}
          </div>
        </div>
      </Modal>
    ),
  },
  'create-tsr-3': {
    place: 'Create Assignment',
    from: FORM,
    says: ['Assignment Details', 'Assignment Name', 'Open Date & Time', 'Due Date & Time'],
    spotlight: { target: `${SPOT} button`, tag: 'Set this', align: 'end' },
    anchor: 'bottom',
    draw: () => (
      <Modal {...dialog} title="Create Assignment">
        <div className="gt-scene-stack">
          <h4 className="gt-scene-heading">Assignment Details</h4>
          <Input label="Assignment Name" value="TSR 6" onChange={noop} />
          <DatePickerField label="Open Date & Time" showTime value="2027-02-21 09:00" onChange={noop} />
          <div data-spot=""><DatePickerField label="Due Date & Time" showTime value="2027-02-24 23:59" onChange={noop} /></div>
        </div>
      </Modal>
    ),
  },
  'create-tsr-4': {
    place: 'Create Assignment',
    from: FORM,
    says: ['legend="Status"', "label: 'Draft'", DRAFT, "label: 'Published'", PUBLISHED, 'Cancel', 'Create Assignment </Button>'],
    spotlight: { target: `${SPOT} label:last-of-type`, tag: 'Pick this', side: 'bottom', align: 'end' },
    anchor: 'bottom',
    draw: () => (
      <Modal
        {...dialog}
        title="Create Assignment"
        footer={<><Button variant="outline">Cancel</Button><Button>Create Assignment</Button></>}
      >
        <div data-spot="" style={{ paddingBottom: 16 }}>
          <RadioGroup
            legend="Status"
            variant="card"
            value="published"
            onChange={noop}
            options={[
              { value: 'draft', label: 'Draft', description: DRAFT },
              { value: 'published', label: 'Published', description: PUBLISHED },
            ]}
          />
        </div>
      </Modal>
    ),
  },
};
