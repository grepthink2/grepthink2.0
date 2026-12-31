import { Copy } from 'lucide-react';
import { Badge } from '@components/Badge/Badge';
import { Button } from '@components/Button/Button';
import { Card } from '@components/Card/Card';
import { DatePickerField } from '@components/DatePickerField/DatePickerField';
import { Input } from '@components/Input/Input';
import { Modal } from '@components/Modal/Modal';
import { Select } from '@components/Select/Select';
import type { DrawnScene, Guide } from '../../guideTypes';
import { Page } from '../parts/Page';
import { SidebarScene } from '../parts/SidebarScene';
import { dialog, noop, SPOT } from '../parts/stage';
import { sample } from '../sample';

export const guide: Guide = {
  id: 'create-class',
  title: 'Create a class',
  outcome: 'A class with a code your students can join with.',
  icon: 'CirclePlus',
  open: { dialog: 'create-class', label: 'Create Class' },
  steps: [
    { text: 'Press **Create Class**, under **Classes** in the sidebar.', scene: 'create-class-1' },
    { text: 'Fill in **School**, **Course Name**, **Term** and the term\'s first and last days.', scene: 'create-class-2' },
    { text: 'Press **Create Class**.', scene: 'create-class-3' },
    { text: 'Copy the class code in **My Classes** and send it to your students.', scene: 'create-class-4' },
  ],
};

const { name, school, term, code, firstWeek, lastDay } = sample.class;
const FORM = 'features/app/components/Classes/CreateClassModal.tsx';

export const scenes: Record<string, DrawnScene> = {
  'create-class-1': {
    place: 'Sidebar',
    from: 'features/app/config/sidebar.ts',
    says: ["title: 'Classes'", 'My Classes', 'Create Class', 'Dashboard', "title: 'Teams'"],
    spotlight: { target: SPOT, tag: 'Press', side: 'beside' },
    draw: () => <SidebarScene role="instructor" from="Classes" to="Teams" mark="Create Class" />,
  },
  'create-class-2': {
    place: 'Add New Class',
    from: FORM,
    says: ['Add New Class', '> School </label>', 'Course Name', '>Term</label>', "'Fall', 'Winter', 'Spring', 'Summer'"],
    spotlight: { target: `${SPOT} input`, tag: 'Type here', align: 'end' },
    anchor: 'top',
    draw: () => (
      <Modal {...dialog} title="Add New Class" width={600}>
        <div className="gt-scene-stack">
          <Select label="School" value={school} onChange={noop} options={[{ value: school, label: school }]} />
          <div data-spot=""><Input label="Course Name" value={name} onChange={noop} /></div>
          <div>
            <div className="gt-scene-label">Term</div>
            <div className="gt-scene-row gt-scene-row--wrap">
              {['Fall', 'Winter', 'Spring', 'Summer'].map((t) => (
                <Button key={t} size="sm" variant={t === term ? 'primary' : 'outline'}>{t}</Button>
              ))}
            </div>
          </div>
        </div>
      </Modal>
    ),
  },
  'create-class-3': {
    place: 'Add New Class',
    from: FORM,
    says: ['First Week of Term', 'Last Day of Classes', 'Before finals week', 'Cancel', 'Create Class </Button>'],
    spotlight: { target: SPOT, tag: 'Press', align: 'end' },
    anchor: 'bottom',
    draw: () => (
      <Modal
        {...dialog}
        title="Add New Class"
        width={600}
        footer={<><Button variant="outline">Cancel</Button><Button data-spot="">Create Class</Button></>}
      >
        <div className="gt-scene-stack">
          <DatePickerField label="First Week of Term" value={firstWeek} onChange={noop} />
          <DatePickerField label="Last Day of Classes" value={lastDay} onChange={noop} helperText="Before finals week" />
        </div>
      </Modal>
    ),
  },
  'create-class-4': {
    place: 'My Classes',
    from: 'features/app/pages/MyClasses.tsx',
    says: ['Copy access code', 'Active', 'enrolled'],
    spotlight: { target: SPOT, tag: 'Copy', side: 'beside' },
    draw: () => (
      <Page>
        <Card>
          <div className="gt-scene-stack">
            <div className="gt-scene-row">
              <Button size="sm" data-spot="" iconRight={<Copy size={14} />}><span className="gt-scene-code">{code}</span></Button>
            </div>
            <div>
              <div className="gt-scene-heading">{name}</div>
              <div className="gt-scene-muted">{term} term</div>
            </div>
            <div><Badge status="class.active" size="sm" /></div>
            <div className="gt-scene-muted">0 enrolled</div>
          </div>
        </Card>
      </Page>
    ),
  },
};
