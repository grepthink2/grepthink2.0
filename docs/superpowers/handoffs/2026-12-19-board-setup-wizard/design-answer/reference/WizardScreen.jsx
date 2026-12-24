import React from 'react';
import { Button, ToastStack, useToasts } from '@gt/kit';
import data from '../../design_handoff_board_setup/sample-data.json';
import { AppShell, DemoHost, PageHeader, readParams } from './Shell.jsx';
import { BoardSetupWizard } from './BoardSetup.jsx';
import { CreateAssignmentWizard, CreateProjectWizard, PlainWizard } from './WizardFlows.jsx';

const DEFAULTS = { flow: 'project', step: '1', state: 'rest', theme: 'light', width: 'full' };
const GROUPS = [
  { key: 'flow', label: 'Flow', options: [['project', 'Create project (page)'], ['assignment', 'Create assignment (dialog)'], ['board', 'Board setup (page)'], ['three', '3 steps'], ['six', '6 steps'], ['seven', '7 steps']], reset: { step: '1', state: 'rest' } },
  { key: 'step', label: 'Step', options: [['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5']], when: (s) => ['project', 'assignment', 'board'].includes(s.flow) },
  { key: 'state', label: 'State', options: [['rest', 'At rest'], ['errors', 'Errors'], ['review', 'Review'], ['leave', 'Leaving'], ['saving', 'Saving'], ['failed', 'Save failed']], when: (s) => ['project', 'assignment'].includes(s.flow) },
  { key: 'theme', label: 'Theme', options: [['light', 'Light'], ['dark', 'Dark']] },
  { key: 'width', label: 'Width', options: [['full', 'Desktop'], ['768', '768'], ['375', '375']] },
];
const PROJECT = { name: 'Tidepool', teamSize: '4', description: 'A phone app for logging tide readings on field trips, with an offline queue for places without signal.', skills: [], roles: [], members: ['Jonah Whitfield', 'Mei Okafor'] };
const ASSIGNMENT = { template: 'tsr', name: 'TSR 4', instructions: '', opens: '2027-02-01 09:00', due: '2027-02-05 23:59', status: 'draft' };

function Screen() {
  const p = readParams(DEFAULTS);
  const { toasts, push, dismiss } = useToasts();
  const [open, setOpen] = React.useState(true);
  const [created, setCreated] = React.useState(false);
  React.useEffect(() => { document.documentElement.dataset.theme = p.theme; }, []);
  const filled = ['review', 'saving', 'failed', 'leave'].includes(p.state);
  const last = p.flow === 'project' ? 5 : 4;
  const step = p.state === 'review' || p.state === 'saving' || p.state === 'failed' ? last : p.state === 'errors' ? 2 : Math.min(Number(p.step), last);
  const common = {
    initialStep: step - 1, scenario: p.state === 'saving' || p.state === 'failed' ? p.state : 'ok',
    attempted: p.state === 'errors' ? (p.flow === 'project' ? ['description'] : ['details']) : undefined,
    onDone: () => { setCreated(true); setOpen(false); push('success', p.flow === 'project' ? 'Project created' : 'Assignment created'); },
    onCancel: () => { setCreated(true); setOpen(false); },
    initialState: p.state === 'leave' ? { dirty: true, confirm: 'leave' } : undefined,
  };
  React.useEffect(() => {
    if (p.state === 'saving' || p.state === 'failed') setTimeout(() => document.querySelector('.gt-wizard__foot-end .gt-button--primary')?.click(), 60);
  }, []);

  let content; let active = 'Projects'; let head;
  if (p.flow === 'assignment') {
    active = 'Modules';
    head = <PageHeader title="Modules" subtitle="CSE 115B · Winter 2027" actions={<Button variant="primary" onClick={() => { setCreated(false); setOpen(true); }}>Create assignment</Button>} />;
    content = (
      <div className="kit-pad kit-stack">
        <div className="kit-stub"><h2>Team status reports</h2><p>TSR 1 to TSR 3 are closed.</p></div>
        <CreateAssignmentWizard key={String(created)} open={open} draft={filled && p.state !== 'leave' ? ASSIGNMENT : p.state === 'errors' ? { ...ASSIGNMENT, name: '', opens: '', due: '' } : undefined} {...common} />
      </div>
    );
  } else if (p.flow === 'project') {
    head = <PageHeader back="Projects" title="New project" subtitle="CSE 115B · Winter 2027" />;
    content = created
      ? <div className="kit-pad kit-stub"><h2>Back on Projects</h2><p>The wizard has closed and its draft is gone.</p><Button variant="secondary" onClick={() => setCreated(false)}>Start again</Button></div>
      : <CreateProjectWizard draft={filled && p.state !== 'leave' ? PROJECT : p.state === 'errors' ? { ...PROJECT, description: 'Tides.', members: [] } : undefined} {...common} />;
  } else if (p.flow === 'board') {
    head = <PageHeader back="Tidepool" title="Scrum Board" subtitle="Tidepool" />;
    content = <BoardSetupWizard data={{ columns: data.cases.needs_setup.columns.map(({ id, label }) => ({ id, label })), repos: [] }} initialStep={Math.min(Number(p.step), 3) - 1} onDone={() => push('success', 'Board set up')} />;
  } else {
    head = <PageHeader back="Kit" title="Wizard" subtitle="A plain flow, to show the Stepper at three, six and seven steps" />;
    content = <PlainWizard portal count={{ three: 3, six: 6, seven: 7 }[p.flow]} initialStep={p.flow === 'three' ? 1 : 3} optionalAt={p.flow === 'three' ? [2] : [4]} />;
  }
  return (
    <AppShell active={active} title={active}>
      {head}
      {content}
      <ToastStack toasts={toasts} onDismiss={dismiss} />
    </AppShell>
  );
}

export function WizardPage() {
  return new URLSearchParams(window.location.search).has('frame') ? <Screen /> : <DemoHost groups={GROUPS} defaults={DEFAULTS} />;
}
