import { Plus, Settings } from 'lucide-react';
import { Button } from '@components/Button/Button';
import { Card } from '@components/Card/Card';
import { IconButton } from '@components/IconButton/IconButton';
import { Input } from '@components/Input/Input';
import { Modal } from '@components/Modal/Modal';
import { SegmentedControl } from '@components/SegmentedControl/SegmentedControl';
import { Select } from '@components/Select/Select';
import type { DrawnScene, Guide } from '../../guideTypes';
import { Page } from '../parts/Page';
import { SprintCard } from '../parts/SprintCard';
import { dialog, noop, SPOT } from '../parts/stage';
import { sample } from '../sample';

export const guide: Guide = {
  id: 'scrum-board',
  title: 'Use the scrum board',
  outcome: 'A story on your team\'s board, with its tasks.',
  icon: 'FolderKanban',
  open: { to: '/app/my-project', label: 'My Project' },
  steps: [
    { text: 'Open **My Project** and press **Open board**.', scene: 'scrum-board-1' },
    { text: 'Press **New Story** at the top of the board.', scene: 'scrum-board-2' },
    { text: 'Give the story a **Title**, then press **Create story**.', scene: 'scrum-board-3' },
    { text: 'In the story that opens, press **Add task** for each piece of work.', scene: 'scrum-board-4' },
  ],
};

const STORY = 'Show the tide for any beach';
const VIEWS = ['Board', 'Backlog', 'Burnup', 'Documents'].map((label) => ({ value: label, label }));

export const scenes: Record<string, DrawnScene> = {
  'scrum-board-1': {
    place: 'My Project',
    from: 'features/app/components/Project/SprintProgressCard.tsx',
    says: ['Sprint progress', 'in the backlog', 'Open board <ArrowRight', 'Documents <ArrowRight'],
    spotlight: { target: SPOT, tag: 'Press', side: 'bottom' },
    draw: () => <Page><SprintCard mark="Open board" /></Page>,
  },
  'scrum-board-2': {
    place: 'Scrum Board',
    from: 'features/scrum/pages/ScrumBoardPage.tsx',
    says: ['>Scrum Board</h1>', 'aria-label="Board settings"', '> New Story </button>', "board: 'Board'", "backlog: 'Backlog'", "burnup: 'Burnup'", "documents: 'Documents'"],
    spotlight: { target: SPOT, tag: 'Press', side: 'bottom', align: 'end' },
    draw: () => (
      <Page>
        <div className="gt-scene-row">
          <div className="gt-scene-grow">
            <div className="gt-scene-heading">Scrum Board</div>
            <div className="gt-scene-muted">{sample.team}</div>
          </div>
          <span className="gt-scene-wide"><Button size="sm" variant="outline">Sprint 2</Button></span>
          <span className="gt-scene-wide">
            <IconButton size="sm" ariaLabel="Board settings" tooltip={false}><Settings size={16} /></IconButton>
          </span>
          <Button size="sm" data-spot="">New Story</Button>
        </div>
        <div className="gt-scene-wide">
          <SegmentedControl size="sm" ariaLabel="Board views" options={VIEWS} value="Board" onChange={noop} />
        </div>
        <div style={{ marginTop: 20 }}>
          <Card>
            <div className="gt-scene-muted gt-scene-code">US-1</div>
            <div className="gt-scene-name">Mark the tide pools</div>
            <div className="gt-scene-muted">1/3 tasks · 3/8h</div>
          </Card>
        </div>
      </Page>
    ),
  },
  'scrum-board-3': {
    place: 'New story',
    from: 'features/scrum/components/StoryEditorModal.tsx',
    says: ['title="New story"', '>Title</span>', '>Assignee</span>', '>Unassigned</option>', '>Sprint</span>', '>Cancel</Button>', '>Create story</Button>'],
    spotlight: { target: SPOT, tag: 'Press', align: 'end' },
    anchor: 'bottom',
    draw: () => (
      <Modal
        {...dialog}
        title="New story"
        width={460}
        footer={<><Button variant="outline">Cancel</Button><Button data-spot="">Create story</Button></>}
      >
        <div className="gt-scene-stack">
          <Input label="Title" value={STORY} onChange={noop} />
          <div className="gt-scene-two gt-scene-wide">
            <Select label="Assignee" value="" onChange={noop} options={[{ value: '', label: 'Unassigned' }]} />
            <Select label="Sprint" value="2" onChange={noop} options={[{ value: '2', label: 'Sprint 2' }]} />
          </div>
        </div>
      </Modal>
    ),
  },
  'scrum-board-4': {
    place: 'Story',
    from: 'features/scrum/components/StoryModal.tsx',
    says: ['>Tasks</h3>', 'No tasks yet.', '/> Add task </button>'],
    spotlight: { target: SPOT, tag: 'Press', side: 'beside' },
    anchor: 'top',
    draw: () => (
      <Modal
        {...dialog}
        title={<><span className="gt-scene-muted gt-scene-code">US-2</span><br />{STORY}</>}
        width={460}
      >
        <div className="gt-scene-label">Tasks</div>
        <p className="gt-scene-muted" style={{ margin: '0 0 12px' }}>No tasks yet.</p>
        <Button size="sm" variant="outline" style={{ borderStyle: 'dashed' }} data-spot="" iconLeft={<Plus size={14} />}>Add task</Button>
      </Modal>
    ),
  },
};
