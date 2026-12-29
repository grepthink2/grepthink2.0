import { Plus } from 'lucide-react';
import { Badge } from '@components/Badge/Badge';
import { Button } from '@components/Button/Button';
import { Card } from '@components/Card/Card';
import { Input } from '@components/Input/Input';
import { Table } from '@components/Table/Table';
import { ACTION_LISTS } from '@features/documents/utils/documentBody';
import type { DrawnScene, Guide } from '../../guideTypes';
import { Page } from '../parts/Page';
import { SprintCard } from '../parts/SprintCard';
import { noop, SPOT } from '../parts/stage';

export const guide: Guide = {
  id: 'team-document',
  title: 'Write a team document',
  outcome: 'Your sprint report started and saved.',
  icon: 'BookOpen',
  open: { to: '/app/my-project', label: 'My Project' },
  steps: [
    { text: 'Open **My Project** and press **Documents**.', scene: 'team-document-1' },
    { text: 'Press **Start** on your sprint\'s report.', scene: 'team-document-2' },
    { text: 'Press **Add an action** under each heading, and write what your team will do.', scene: 'team-document-3' },
    { text: 'Press **Save** to keep what you wrote.', scene: 'team-document-4' },
  ],
};

const REPORTS = [
  { id: '1', title: 'Sprint 1 report', status: 'document.final' },
  { id: '2', title: 'Sprint 2 report', status: 'document.not_started' },
] as const;

export const scenes: Record<string, DrawnScene> = {
  'team-document-1': {
    place: 'My Project',
    from: 'features/app/components/Project/SprintProgressCard.tsx',
    says: ['Sprint progress', 'in the backlog', 'Open board <ArrowRight', 'Documents <ArrowRight'],
    spotlight: { target: SPOT, tag: 'Press', side: 'bottom' },
    draw: () => <Page><SprintCard mark="Documents" /></Page>,
  },
  'team-document-2': {
    place: 'Scrum Board · Documents',
    from: 'features/documents/components/DocumentsTab.tsx',
    says: ['>Sprints</h2>', "label: 'Document'", "label: 'Status'", 'STATE_BADGE[documentState(row.document)]', "> Start{' '}<span"],
    spotlight: { target: SPOT, tag: 'Press', side: 'bottom', align: 'end' },
    draw: () => (
      <Page>
        <h4 className="gt-scene-heading">Sprints</h4>
        <Card padded={false}>
          <Table
            dense
            caption="Sprint documents"
            columns={[
              { key: 'title', label: 'Document', rowHeader: true },
              { key: 'status', label: 'Status', className: 'gt-scene-wide', render: ({ status }) => <Badge status={status} size="sm" /> },
              {
                key: 'action',
                label: '',
                render: ({ status }) => status === 'document.not_started' && <Button size="sm" variant="outline" data-spot="">Start</Button>,
              },
            ]}
            rows={[...REPORTS]}
          />
        </Card>
      </Page>
    ),
  },
  'team-document-3': {
    place: 'Sprint 2 report',
    from: 'features/documents/components/SprintReportEditor.tsx',
    says: ['ACTION_LISTS.map', 'addLabel="Add an action"', 'label={<>Action{where}</>}', "'No actions yet.'"],
    spotlight: { target: SPOT, tag: 'Press', side: 'bottom' },
    draw: () => (
      <Page>
        <Card>
          <div className="gt-scene-row gt-scene-row--spread">
            {ACTION_LISTS.map(({ key, label }) => (
              <div key={key} className={key === 'stop' ? undefined : 'gt-scene-wide'}>
                <h4 className="gt-scene-heading">{label}</h4>
                <p className="gt-scene-muted" style={{ margin: '4px 0 8px' }}>No actions yet.</p>
                <Button size="sm" variant="ghost" style={{ padding: '0 8px' }} data-spot={key === 'stop' ? '' : undefined} iconLeft={<Plus size={14} />}>Add an action</Button>
              </div>
            ))}
          </div>
        </Card>
      </Page>
    ),
  },
  'team-document-4': {
    place: 'Sprint 2 report',
    from: 'features/documents/components/DocumentShell.tsx',
    says: ['>Save</Button>', "'Unsaved changes'", 'STATE_BADGE[state]'],
    spotlight: { target: SPOT, tag: 'Press' },
    draw: () => (
      <Page>
        <Card>
          <div className="gt-scene-stack">
            <div className="gt-scene-row">
              <h4 className="gt-scene-heading">Sprint 2 report</h4>
              <Badge status="document.draft" size="sm" />
            </div>
            <div className="gt-scene-row" style={{ marginTop: 16 }}>
              <Button size="sm" data-spot="">Save</Button>
              <span className="gt-scene-muted">Unsaved changes</span>
            </div>
            <Input label="Action" value="Demo each story as it is finished" onChange={noop} />
          </div>
        </Card>
      </Page>
    ),
  },
};
