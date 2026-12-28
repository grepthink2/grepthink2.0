import { ArrowLeft, ArrowRight, CirclePlus, GitFork, GripVertical, Save, UserPlus } from 'lucide-react';
import { Alert } from '@components/Alert/Alert';
import { Button } from '@components/Button/Button';
import { Card } from '@components/Card/Card';
import { Table } from '@components/Table/Table';
import type { DrawnScene, Guide } from '../../guideTypes';
import { Page } from '../parts/Page';
import { SPOT } from '../parts/stage';
import { sample } from '../sample';

export const guide: Guide = {
  id: 'assign-students',
  title: 'Put students on teams',
  outcome: 'Every student assigned to a project.',
  icon: 'FolderKanban',
  open: { to: '/app/projects', label: 'Projects' },
  steps: [
    { text: 'Open **Projects** and press **Assign**.', scene: 'assign-students-1' },
    { text: 'Set the seats of each project, then press **Continue to Assign**.', scene: 'assign-students-2' },
    { text: 'Pick a project, then drag students into its open seats.', scene: 'assign-students-3' },
    { text: 'Press **Save assignments**.', scene: 'assign-students-4' },
  ],
};

const { team, project } = sample;
const [rhea, jonah, mei, tomas] = sample.members;
const PROJECTS = [
  { id: 'team', name: team, seats: 4, taken: 2 },
  { id: 'project', name: project.name, seats: project.size, taken: project.members },
];
/** The sample team's seats: two taken, two open. */
const SEATS = [rhea, mei, null, null];

export const scenes: Record<string, DrawnScene> = {
  'assign-students-1': {
    place: 'Projects',
    from: 'features/app/components/Project/AssignProjectsButton.tsx',
    says: ['label="Assign"'],
    spotlight: { target: SPOT, tag: 'Press', side: 'beside' },
    draw: () => (
      <Page>
        <div className="gt-scene-row gt-scene-row--wrap">
          <Button iconLeft={<CirclePlus size={16} />}>Add Project</Button>
          <Button data-spot="" iconLeft={<GitFork size={16} />}>Assign</Button>
        </div>
        <Card padded={false}>
          <Table
            dense
            caption="Projects"
            columns={[{ key: 'name', label: 'Name', rowHeader: true }, { key: 'taken', label: 'Team Size' }]}
            rows={PROJECTS}
          />
        </Card>
      </Page>
    ),
  },
  'assign-students-2': {
    place: 'Staffing',
    from: 'features/app/components/Project/Assign/Staffing.tsx',
    says: ['Project Staffing', 'Continue to Assign'],
    spotlight: { target: SPOT, tag: 'Press', side: 'top', align: 'end' },
    draw: () => (
      <Page>
        <div className="gt-scene-row gt-scene-row--spread">
          <div className="gt-scene-heading gt-scene-wide">Project Staffing</div>
          <Button size="sm" data-spot="" iconRight={<ArrowRight size={16} />}>Continue to Assign</Button>
        </div>
        <Card padded={false}>
          <Table
            dense
            caption="Projects"
            columns={[
              { key: 'name', label: 'Project name', rowHeader: true },
              {
                key: 'seats',
                label: 'Seats',
                render: ({ seats }) => (
                  <div className="gt-scene-row">
                    <Button size="sm" variant="outline">−</Button>
                    <span className="gt-scene-name">{seats}</span>
                    <Button size="sm">+</Button>
                  </div>
                ),
              },
            ]}
            rows={PROJECTS}
          />
        </Card>
      </Page>
    ),
  },
  'assign-students-3': {
    place: 'Assign Projects',
    from: 'features/app/components/Project/Assign/StudentDropSlot.tsx',
    says: ['Drag a student here', 'GripVertical'],
    spotlight: { target: SPOT, tag: 'Drag', side: 'bottom', align: 'end' },
    anchor: 'top',
    draw: () => (
      <Page top>
        <div className="gt-scene-row" style={{ flexWrap: 'wrap', alignItems: 'flex-start', gap: 16 }}>
          <div className="gt-scene-stack" style={{ flex: '1 1 170px', gap: 8 }}>
            <div className="gt-scene-heading">Available Students</div>
            <Card bordered className="gt-scene-wide"><div className="gt-scene-name">{jonah}</div></Card>
            <Card bordered data-spot=""><div className="gt-scene-name">{tomas}</div></Card>
          </div>
          <div className="gt-scene-stack" style={{ flex: '1 1 170px', gap: 8 }}>
            <div className="gt-scene-heading">{team}</div>
            {SEATS.map((student, i) => (
              <Card key={i} bordered style={student ? undefined : { borderStyle: 'dashed' }}>
                <div className="gt-scene-row">
                  {student ? <GripVertical size={16} /> : <UserPlus size={16} />}
                  {student ? <span className="gt-scene-name">{student}</span> : <span className="gt-scene-muted">Drag a student here</span>}
                </div>
              </Card>
            ))}
          </div>
        </div>
      </Page>
    ),
  },
  'assign-students-4': {
    place: 'Assign Projects',
    from: 'features/app/components/Project/Assign/Assign.tsx',
    says: ['Back to Staffing', 'Save assignments', 'You have unsaved placements. Click Save assignments to apply them.'],
    spotlight: { target: SPOT, tag: 'Press', side: 'top', align: 'end' },
    draw: () => (
      <Page>
        <div className="gt-scene-row gt-scene-row--spread">
          <span className="gt-scene-wide">
            <Button size="sm" variant="outline" iconLeft={<ArrowLeft size={15} />}>Back to Staffing</Button>
          </span>
          <Button size="sm" data-spot="" iconLeft={<Save size={16} />}>Save assignments</Button>
        </div>
        <Alert>You have unsaved placements. Click Save assignments to apply them.</Alert>
      </Page>
    ),
  },
};
