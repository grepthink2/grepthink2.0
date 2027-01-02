import { Button } from '@components/Button/Button';
import { Card } from '@components/Card/Card';
import { FilterChip } from '@components/FilterChip/FilterChip';
import { Input } from '@components/Input/Input';
import { Textarea } from '@components/Textarea/Textarea';
import { ROLE_OPTIONS } from '@features/app/lookingForRoles';
import type { DrawnScene, Guide } from '../../guideTypes';
import { Page } from '../parts/Page';
import { noop, SPOT } from '../parts/stage';

export const guide: Guide = {
  id: 'start-project',
  title: 'Start your own project',
  outcome: 'A project of your own that classmates can ask to join.',
  icon: 'FolderPlus',
  open: { to: '/app/create-project', label: 'Create Project' },
  steps: [
    { text: 'Open **Create Project** and type your project\'s title.', scene: 'start-project-1' },
    { text: 'Answer the prompts under **Project Description**.', scene: 'start-project-2' },
    { text: 'Type your team\'s size, counting yourself, under **Team Size**.', scene: 'start-project-3' },
    { text: 'Press **Create Project**, and classmates can ask to join.', scene: 'start-project-4' },
  ],
};

const TITLE = 'Your Project Title Here';
const PROBLEM = 'What problem are you solving?';
const SIZE = 'How Many People?';
const PITCH = 'Beachgoers get caught by the tide. We show it for any beach, a week ahead.';

/** The first of GrepThink's prompts, which a class asks until its instructor publishes a template of their own. */
const description = (value: string, spot = false) => (
  <Card>
    <h4 className="gt-scene-heading" style={{ marginBottom: spot ? 34 : 14 }}>Project Description</h4>
    <div data-spot={spot ? '' : undefined}>
      <Textarea label="Problem Statement" placeholder={PROBLEM} value={value} onChange={noop} rows={3} />
    </div>
  </Card>
);

export const scenes: Record<string, DrawnScene> = {
  'start-project-1': {
    place: 'Create Project',
    from: 'features/app/components/CreateProject/ProjectHeader.tsx',
    says: ['label="Project title"', TITLE],
    spotlight: { target: `${SPOT} input`, tag: 'Type here', align: 'end' },
    anchor: 'top',
    draw: () => (
      <Page>
        <div data-spot="" style={{ marginTop: 28 }}>
          <Input hideLabel label="Project title" placeholder={TITLE} value="" onChange={noop} />
        </div>
        {description('')}
      </Page>
    ),
  },
  'start-project-2': {
    place: 'Create Project',
    from: 'features/app/components/CreateProject/DescriptionEditor.tsx',
    says: ['>Project Description</h2>', '<DescriptionPrompts'],
    spotlight: { target: `${SPOT} textarea`, tag: 'Type here', align: 'end' },
    draw: () => <Page>{description('', true)}</Page>,
  },
  'start-project-3': {
    place: 'Create Project',
    from: 'features/app/components/CreateProject/TeamSidePanel.tsx',
    says: ['>Team Size</h3>', SIZE, '>Looking for</h3>', '<RolePicker'],
    spotlight: { target: `${SPOT} input`, tag: 'Type here', align: 'end' },
    anchor: 'top',
    draw: () => (
      <Page top>
        <Card>
          <h4 className="gt-scene-heading" style={{ marginBottom: 14 }}>Team Size</h4>
          <div data-spot=""><Input hideLabel label="Team size" placeholder={SIZE} value="" onChange={noop} /></div>
        </Card>
        <Card>
          <h4 className="gt-scene-heading" style={{ marginBottom: 10 }}>Looking for</h4>
          <div className="gt-scene-row" style={{ flexWrap: 'wrap' }}>
            {/* The first two rows: the picture ends there. */}
            {ROLE_OPTIONS.slice(0, 6).map(({ id, label }, i) => <FilterChip key={id} size="sm" className={i < 2 ? undefined : 'gt-scene-wide'}>{label}</FilterChip>)}
          </div>
        </Card>
      </Page>
    ),
  },
  'start-project-4': {
    place: 'Create Project',
    from: 'features/app/components/CreateProject/ProjectFooter.tsx',
    says: ["'Create Project'"],
    spotlight: { target: SPOT, tag: 'Press', align: 'end' },
    anchor: 'bottom',
    draw: () => (
      <Page>
        {description(PITCH)}
        <div className="gt-scene-row" style={{ justifyContent: 'flex-end', marginTop: 28 }}>
          <Button data-spot="">Create Project</Button>
        </div>
      </Page>
    ),
  },
};
