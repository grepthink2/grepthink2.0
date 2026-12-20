import React from 'react';
import { Button, Checkbox, DatePickerField, FieldShell, Input, RadioGroup, Select, Textarea } from '@gt/kit';
import { Wizard } from '../../design_handoff_board_setup/components/Wizard.jsx';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const failOnce = (scenario, message) => { let n = 0; return async () => { if (scenario === 'saving') await new Promise(() => {}); await wait(900); if (scenario === 'failed' && n++ === 0) throw new Error(message); }; };

const TEMPLATE = 'Problem:\nWho it is for:\nWhat we will build this quarter:';
const SKILLS = ['React', 'Python', 'SQL', 'UI design', 'Testing', 'DevOps'];
const ROLES = ['Product Owner', 'Scrum Master', 'Developer', 'Designer'];
const CLASSMATES = ['Jonah Whitfield', 'Mei Okafor', 'Tomas Lindqvist', 'Priya Raman', 'Andre Silva'];
const toggle = (list, v) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

function Checks({ legend, hint, options, value, onChange, error }) {
  return (
    <FieldShell group label={legend} helperText={hint} error={error}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 8 }}>
        {options.map((o) => <Checkbox key={o} label={o} checked={value.includes(o)} onChange={() => onChange(toggle(value, o))} />)}
      </div>
    </FieldShell>
  );
}

/** Create project on the Wizard, page form: Basics, Description, Skills and roles, Team, Review. Today's fields, laid out as steps. */
export function CreateProjectWizard({ initialStep = 0, attempted, scenario = 'ok', draft, portal = true, onDone, onCancel, initialState }) {
  const save = failOnce(scenario, 'The project could not be created (500).');
  const steps = [
    {
      id: 'basics', label: 'Basics', heading: 'Name the project',
      validate: (d) => ({ ...(d.name.trim() ? {} : { name: 'Give the project a name' }), ...(d.teamSize ? {} : { teamSize: 'Choose a team size' }) }),
      render: ({ draft: d, set, errors }) => (
        <>
          <Input label="Project name" value={d.name} onChange={(e) => set({ name: e.target.value })} error={errors.name} maxLength={60} />
          <Select label="Team size" value={d.teamSize} onChange={(e) => set({ teamSize: e.target.value })} error={errors.teamSize} placeholder="Choose a size"
            options={['3', '4', '5', '6'].map((n) => ({ value: n, label: `${n} people` }))} helperText="Counting you." />
        </>
      ),
      summary: (d) => [{ label: 'Project name', value: d.name }, { label: 'Team size', value: d.teamSize ? `${d.teamSize} people` : '' }],
    },
    {
      id: 'description', label: 'Description', heading: 'Describe it',
      lede: 'Classmates read this when they decide which project to join.',
      validate: (d) => (d.description.trim().length >= 20 ? {} : { description: 'Describe the project in a sentence or two (20 characters or more)' }),
      render: ({ draft: d, set, errors }) => (
        <>
          <Textarea label="Description" rows={7} value={d.description} onChange={(e) => set({ description: e.target.value })} error={errors.description} maxLength={1200} showCount />
          <div><Button variant="secondary" size="sm" onClick={() => set({ description: d.description ? `${d.description}\n\n${TEMPLATE}` : TEMPLATE })}>Insert the template</Button></div>
        </>
      ),
      summary: (d) => [{ label: 'Description', value: d.description }],
    },
    {
      id: 'skills', label: 'Skills and roles', optional: true, heading: 'Skills and roles wanted',
      lede: 'Optional. It helps classmates see where they fit.',
      render: ({ draft: d, set }) => (
        <>
          <Checks legend="Skills wanted" options={SKILLS} value={d.skills} onChange={(skills) => set({ skills })} />
          <Checks legend="Roles wanted" options={ROLES} value={d.roles} onChange={(roles) => set({ roles })} />
        </>
      ),
      summary: (d) => [{ label: 'Skills wanted', value: d.skills }, { label: 'Roles wanted', value: d.roles }],
    },
    {
      id: 'team', label: 'Team', heading: 'Invite teammates',
      lede: 'Optional. Anyone you leave out can still ask to join.',
      validate: (d) => (d.teamSize && d.members.length > Number(d.teamSize) - 1 ? { members: `A team of ${d.teamSize} has room for ${Number(d.teamSize) - 1} teammates` } : {}),
      render: ({ draft: d, set, errors }) => <Checks legend="Classmates" hint={d.teamSize ? `Up to ${Number(d.teamSize) - 1}, for a team of ${d.teamSize}.` : undefined} options={CLASSMATES} value={d.members} onChange={(members) => set({ members })} error={errors.members} />,
      summary: (d) => [{ label: 'Invited', value: d.members }],
    },
    { id: 'review', label: 'Review', review: true, heading: 'Check it over', lede: 'This is what will be created. Edit takes you back to the step.' },
  ];
  return (
    <Wizard title="Create a project" description="Five short steps. Nothing is created until the last one." steps={steps} portal={portal}
      initialStep={initialStep} initialAttempted={attempted} initialState={initialState}
      initialDraft={draft || { name: '', teamSize: '', description: '', skills: [], roles: [], members: [] }}
      finishLabel="Create project" finishBusyLabel="Creating…" onFinish={async (d) => { await save(); onDone?.(d); }} onCancel={onCancel}
      asideTitle="What happens next"
      aside={() => (
        <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13, color: 'var(--gt-text-secondary)' }}>
          <li>The project is listed as open in your class.</li>
          <li>Invited classmates get a notification; others can ask to join.</li>
          <li>You can edit everything here until teams are locked.</li>
        </ul>
      )}
      note="Nothing is saved until you choose Create project. Leaving this page discards what you've entered." />
  );
}

/** Create assignment on the Wizard, dialog form: Template, Details, Schedule, Review and publish. */
export function CreateAssignmentWizard({ open = true, initialStep = 0, attempted, scenario = 'ok', draft, portal = true, onDone, onCancel, initialState }) {
  const save = failOnce(scenario, 'The assignment could not be created (500).');
  const steps = [
    {
      id: 'template', label: 'Template', heading: 'Start from a template',
      validate: (d) => (d.template ? {} : { template: 'Choose a template' }),
      render: ({ draft: d, set, errors }) => (
        <FieldShell group label="Template" hideLabel error={errors.template}>
          <RadioGroup variant="card" ariaLabel="Template" value={d.template} onChange={(template) => set({ template })} options={[
            { value: 'tsr', label: 'Team status report', description: 'Each student rates the team and themselves.' },
            { value: 'feedback', label: 'Peer feedback', description: 'Written feedback for each teammate.' },
            { value: 'blank', label: 'Blank', description: 'A name and dates; you add the questions later.' },
          ]} />
        </FieldShell>
      ),
      summary: (d) => [{ label: 'Template', value: { tsr: 'Team status report', feedback: 'Peer feedback', blank: 'Blank' }[d.template] }],
    },
    {
      id: 'details', label: 'Details', heading: 'Name it',
      validate: (d) => (d.name.trim() ? {} : { name: 'Give the assignment a name' }),
      render: ({ draft: d, set, errors }) => (
        <>
          <Input label="Name" value={d.name} onChange={(e) => set({ name: e.target.value })} error={errors.name} maxLength={80} />
          <Textarea label="Instructions" optional rows={3} value={d.instructions} onChange={(e) => set({ instructions: e.target.value })} />
        </>
      ),
      summary: (d) => [{ label: 'Name', value: d.name }, { label: 'Instructions', value: d.instructions }],
    },
    {
      id: 'schedule', label: 'Schedule', heading: 'When it opens and when it is due',
      validate: (d) => ({ ...(d.opens ? {} : { opens: 'Choose when it opens' }), ...(!d.due ? { due: 'Choose when it is due' } : d.opens && d.due <= d.opens ? { due: 'The due time must be after it opens' } : {}) }),
      render: ({ draft: d, set, errors }) => (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
          <DatePickerField label="Opens" showTime value={d.opens} onChange={(opens) => set({ opens })} error={errors.opens} />
          <DatePickerField label="Due" showTime value={d.due} onChange={(due) => set({ due })} error={errors.due} />
        </div>
      ),
      summary: (d) => [{ label: 'Opens', value: d.opens }, { label: 'Due', value: d.due }],
    },
    {
      id: 'review', label: 'Review and publish', review: true, heading: 'Review and publish',
      render: ({ draft: d, set }) => (
        <RadioGroup legend="Status" value={d.status} onChange={(status) => set({ status })} options={[
          { value: 'draft', label: 'Save as a draft', description: 'Only course staff see it.' },
          { value: 'published', label: 'Publish', description: 'Students see it when it opens.' },
        ]} />
      ),
    },
  ];
  return (
    <Wizard container="dialog" open={open} title="Create an assignment" description="CSE 115B · Winter 2027" steps={steps} portal={portal} modalSize="lg"
      initialStep={initialStep} initialAttempted={attempted} initialState={initialState}
      initialDraft={draft || { template: '', name: '', instructions: '', opens: '', due: '', status: 'draft' }}
      finishLabel="Create assignment" finishBusyLabel="Creating…" onFinish={async (d) => { await save(); onDone?.(d); }} onCancel={onCancel} />
  );
}

/** A bare flow of n steps, for the gallery: three, six, and seven (where the Stepper turns compact). */
export function PlainWizard({ count = 3, initialStep = 1, portal = false, optionalAt = [] }) {
  const names = ['Start', 'Details', 'Options', 'People', 'Schedule', 'Review', 'Confirm'];
  const steps = Array.from({ length: count }, (_, i) => ({
    id: `s${i}`, label: names[i], optional: optionalAt.includes(i),
    render: ({ draft, set }) => <Input label={`${names[i]} answer`} value={draft[`s${i}`] || ''} onChange={(e) => set({ [`s${i}`]: e.target.value })} />,
  }));
  return <Wizard title={`A flow of ${count} steps`} steps={steps} initialStep={initialStep} portal={portal} onCancel={() => {}} />;
}
