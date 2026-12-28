import { GraduationCap, Plus } from 'lucide-react';
import { Button } from '@components/Button/Button';
import { Card } from '@components/Card/Card';
import { Select } from '@components/Select/Select';
import { Tag } from '@components/Tag/Tag';
import { Toggle } from '@components/Toggle/Toggle';
import type { DrawnScene, Guide } from '../../guideTypes';
import { CurrentTaCard } from '../parts/CurrentTaCard';
import { Page } from '../parts/Page';
import { noop, SPOT } from '../parts/stage';
import { sample } from '../sample';

export const guide: Guide = {
  id: 'add-tas',
  title: 'Add your TAs',
  outcome: 'Your TAs named, each with their teams.',
  icon: 'UserCog',
  open: { to: '/app/ta-management', label: 'TA Management' },
  steps: [
    { text: 'Open **TA Management** and press **Make TA** beside a student.', scene: 'add-tas-1' },
    { text: 'Choose a team under their name, then press **Assign**.', scene: 'add-tas-2' },
    { text: 'Turn on **Can open late windows** to let a TA accept late TSRs.', scene: 'add-tas-3' },
  ],
};

const { ta, team } = sample;
const [, jonah, mei] = sample.members;
const PAGE = 'features/app/pages/TAManagement.tsx';

export const scenes: Record<string, DrawnScene> = {
  'add-tas-1': {
    place: 'TA Management',
    from: PAGE,
    says: ['<h3>Students</h3>', 'Make TA'],
    spotlight: { target: SPOT, tag: 'Press', side: 'bottom', align: 'end' },
    draw: () => (
      <Page>
        <Card>
          <div className="gt-scene-stack" style={{ gap: 8, paddingBottom: 16 }}>
            <div className="gt-scene-heading">Students</div>
            {[jonah, mei, ta].map((name) => (
              <div key={name} className="gt-scene-row gt-scene-row--spread">
                <span className="gt-scene-name">{name}</span>
                <Button size="sm" variant="outline" data-spot={name === ta ? '' : undefined} iconLeft={<GraduationCap size={15} />}>
                  Make TA
                </Button>
              </div>
            ))}
          </div>
        </Card>
      </Page>
    ),
  },
  'add-tas-2': {
    place: 'TA Management',
    from: PAGE,
    says: ['Current TAs', 'Remove TA', 'No assigned projects', 'Assign to project…', '/> Assign </button>'],
    spotlight: { target: SPOT, tag: 'Press', side: 'top', align: 'end' },
    draw: () => (
      <Page>
        <CurrentTaCard>
          <div className="gt-scene-muted">No assigned projects</div>
          <div className="gt-scene-row">
            <div className="gt-scene-grow">
              <Select label="Assign to project…" hideLabel compact value={team} onChange={noop} options={[{ value: team, label: team }]} />
            </div>
            <Button size="sm" data-spot="" iconLeft={<Plus size={15} />}>Assign</Button>
          </div>
        </CurrentTaCard>
      </Page>
    ),
  },
  'add-tas-3': {
    place: 'TA Management',
    from: PAGE,
    says: ['Current TAs', 'Remove TA', 'label="Can open late windows"'],
    spotlight: { target: SPOT, tag: 'Turn on', side: 'beside', align: 'end' },
    draw: () => (
      <Page>
        <CurrentTaCard>
          <div className="gt-scene-row"><div className="gt-scene-row" data-spot=""><Toggle label="Can open late windows" checked onChange={noop} /></div></div>
          <div className="gt-scene-row"><Tag onRemove={noop} removeLabel={`Unassign from ${team}`}>{team}</Tag></div>
        </CurrentTaCard>
      </Page>
    ),
  },
};
