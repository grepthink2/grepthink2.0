import { ArrowRight, FolderKanban, UserPlus } from 'lucide-react';
import { Avatar } from '@components/Avatar/Avatar';
import { Badge } from '@components/Badge/Badge';
import { Button } from '@components/Button/Button';
import { Card } from '@components/Card/Card';
import { Modal } from '@components/Modal/Modal';
import { Tag } from '@components/Tag/Tag';
import { Textarea } from '@components/Textarea/Textarea';
import type { DrawnScene, Guide } from '../../guideTypes';
import { Page } from '../parts/Page';
import { SidebarScene } from '../parts/SidebarScene';
import { dialog, noop, SPOT } from '../parts/stage';
import { sample } from '../sample';

export const guide: Guide = {
  id: 'find-team',
  title: 'Find a team',
  outcome: 'A request sent to a team you want to join.',
  icon: 'Compass',
  open: { to: '/app/browse-projects', label: 'Browse Projects' },
  steps: [
    { text: 'Open **Browse Projects**, under **Team** in the sidebar.', scene: 'find-team-1' },
    { text: 'Open a project that sounds good to you.', scene: 'find-team-2' },
    { text: 'Press **Request to Join**.', scene: 'find-team-3' },
    { text: 'Say hello, then press **Send request**.', scene: 'find-team-4' },
  ],
};

const { project } = sample;
const PROJECTS = [{ name: 'Tidepool', members: 3, size: 4 }, project, { name: 'Redwood Notes', members: 4, size: 4 }];

export const scenes: Record<string, DrawnScene> = {
  'find-team-1': {
    place: 'Sidebar',
    from: 'features/app/config/sidebar.ts',
    says: ["title: 'Classes'", "title: 'Team'", 'My Project', 'Browse Projects', 'Create Project', 'Roster'],
    spotlight: { target: SPOT, tag: 'Press', side: 'beside' },
    draw: () => <SidebarScene role="student" from="Classes" to="Team" mark="Browse Projects" />,
  },
  'find-team-2': {
    place: 'Browse Projects',
    from: 'features/app/components/Project/ProjectGrid.tsx',
    says: ['Open to join', 'Closed', 'members', 'View'],
    spotlight: { target: SPOT, tag: 'Open one' },
    draw: () => (
      <Page>
        <div className="gt-scene-row gt-scene-row--center">
          <div className="gt-scene-cards">
            {PROJECTS.map(({ name, members, size }) => (
              <Card key={name} data-spot={name === project.name ? '' : undefined}>
                <div className="gt-scene-stack">
                  <div className="gt-scene-row gt-scene-row--spread">
                    <FolderKanban size={28} strokeWidth={1.5} />
                    <Badge tone={members < size ? 'success' : 'neutral'} size="sm">{members < size ? 'Open to join' : 'Closed'}</Badge>
                  </div>
                  <div className="gt-scene-heading">{name}</div>
                  <div className="gt-scene-row gt-scene-row--spread">
                    <span className="gt-scene-muted">{members}/{size} members</span>
                    <span className="gt-scene-row gt-scene-name">View <ArrowRight size={14} /></span>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </div>
      </Page>
    ),
  },
  'find-team-3': {
    place: 'Project page',
    from: 'features/app/components/Project/ProjectView.tsx',
    says: ['Request to Join', 'spots available', 'Looking for:'],
    spotlight: { target: SPOT, tag: 'Press', side: 'beside', align: 'end' },
    draw: () => (
      <Page>
        <Card>
          <div className="gt-scene-stack">
            <div className="gt-scene-row">
              <Avatar name={project.name} size="lg" square decorative />
              <div className="gt-scene-grow">
                <div className="gt-scene-heading">{project.name}</div>
                <div className="gt-scene-muted">{sample.class.name}</div>
              </div>
              <span className="gt-scene-muted gt-scene-wide">{project.size - project.members} spots available</span>
            </div>
            <div className="gt-scene-row gt-scene-wide">
              <span className="gt-scene-muted">Looking for:</span>
              <Tag>React</Tag>
              <Tag>Testing</Tag>
            </div>
            <div className="gt-scene-row"><Button data-spot="" iconLeft={<UserPlus size={18} />}>Request to Join</Button></div>
          </div>
        </Card>
      </Page>
    ),
  },
  'find-team-4': {
    place: 'Project Request',
    from: 'features/app/components/Project/RequestModal.tsx',
    says: ['Project Request', 'Add a message', 'Cancel', 'Send request'],
    spotlight: { target: SPOT, tag: 'Press', align: 'end' },
    anchor: 'bottom',
    draw: () => (
      <Modal
        {...dialog}
        title="Project Request"
        width={440}
        footer={<><Button variant="outline">Cancel</Button><Button data-spot="">Send request</Button></>}
      >
        <Textarea
          label="Add a message"
          optional
          value="Hi! I've built two React apps and I'm free Tuesdays."
          onChange={noop}
          rows={4}
        />
      </Modal>
    ),
  },
};
