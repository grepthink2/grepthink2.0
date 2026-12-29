import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubMotion } from '@/test/motion';

const api = vi.hoisted(() => ({ getProjects: vi.fn(), getClassProjects: vi.fn(), createProject: vi.fn(), getProjectTemplate: vi.fn() }));
vi.mock('@/lib/api', () => ({ api }));
const role = vi.hoisted(() => ({ current: 'instructor' }));
const CLASS = vi.hoisted(() => ({ id: 'c1', name: 'CSE 115A' }));
vi.mock('@/lib/classContext', () => ({
  useClass: () => ({ selectedClass: CLASS }),
  useSelectedClassRole: () => role.current,
}));

import CreateProject from '../CreateProject';
import { GREPTHINKS } from './projectTemplate';

let motion: ReturnType<typeof stubMotion>;
beforeEach(() => {
  vi.resetAllMocks();
  role.current = 'instructor';
  api.getProjectTemplate.mockResolvedValue({ template: GREPTHINKS });
  motion = stubMotion();
});
afterEach(() => motion.restore());

const open = () => render(<MemoryRouter><CreateProject /></MemoryRouter>);
const title = () => screen.getByRole('textbox', { name: 'Project title' });
const teamSize = () => screen.getByRole('textbox', { name: 'Team size' });
const create = () => screen.getByRole('button', { name: 'Create Project' });
const skillField = () => screen.getByPlaceholderText('Add Skill');
const list = () => document.querySelector('.create-project__skill-suggestions');

describe('CreateProject: its errors', () => {
  it('folds a field\'s error under it, and moves focus there', async () => {
    const user = userEvent.setup();
    open();
    await waitFor(() => expect(create()).toBeEnabled());
    await user.click(create());
    expect(title()).toHaveFocus();
    expect(title()).toHaveAccessibleDescription('Project title is required');
    expect(title()).toBeInvalid();

    await user.type(title(), 'Trailhead');
    await user.click(create());
    expect(title()).toBeValid();
    expect(screen.getByText('Project title is required').closest('[inert]')).not.toBeNull();
    expect(teamSize()).toHaveFocus();
    expect(teamSize()).toHaveAccessibleDescription('Team size must be a number greater than 0');
    await motion.finish();
    expect(screen.queryByText('Project title is required')).not.toBeInTheDocument();
  });

  it('folds in what the server refused', async () => {
    api.createProject.mockRejectedValue(new Error('The class is closed'));
    const user = userEvent.setup();
    open();
    await user.type(title(), 'Trailhead');
    await user.type(teamSize(), '4');
    await waitFor(() => expect(create()).toBeEnabled());
    await user.click(create());
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The class is closed');
    expect(alert.closest('.gt-fold')).toHaveAttribute('data-folding');
  });

  it('is an alert from its first frame when the person has a team already', async () => {
    role.current = 'student';
    api.getProjects.mockResolvedValue({ projects: [{ id: 'p1' }] });
    api.getClassProjects.mockResolvedValue({ projects: [{ id: 'p1', name: 'Robot Arm' }] });
    open();
    expect(await screen.findByRole('alert')).toHaveTextContent('You are already a member of Robot Arm.');
    expect(screen.getByRole('link', { name: 'Go to your project' })).toHaveAttribute('href', '/app/projects/p1');
    expect(create()).toBeDisabled();
  });
});

describe('CreateProject: skills', () => {
  it('keeps the list as it is filtered, and what it found as it leaves; the field keeps its focus', async () => {
    const user = userEvent.setup();
    open();
    await user.click(skillField());
    const panel = list();
    await user.type(skillField(), 'react');
    expect(list()).toBe(panel);
    const found = panel?.textContent;
    await user.click(screen.getByText('React', { selector: '.create-project__skill-suggestion' }));
    expect(skillField()).toHaveFocus();
    expect(skillField()).toHaveValue('');
    expect(panel).toHaveAttribute('inert');
    expect(panel?.textContent).toBe(found);
    await motion.finish();
    expect(list()).toBeNull();
    await user.click(skillField());
    expect(list()).not.toBeNull();
  });

  it('closes the list as soon as the field is left', async () => {
    const user = userEvent.setup();
    open();
    await user.click(skillField());
    await user.tab();
    expect(list()).toHaveAttribute('inert');
  });

  it('fades a skill in and out, and one that comes back stays', async () => {
    const user = userEvent.setup();
    open();
    const tag = () => screen.queryByTitle('Click to remove Knots');
    await user.type(skillField(), 'Knots{Enter}');
    expect(tag()).toHaveClass('create-project__skill-tag--arriving');
    await user.click(tag()!);
    expect(tag()).toHaveClass('create-project__skill-tag--leaving');
    expect(tag()).toHaveAttribute('inert');
    await user.type(skillField(), 'Knots{Enter}');
    await motion.finish();
    expect(tag()).toHaveClass('create-project__skill-tag--arriving');
    await user.click(tag()!);
    await motion.finish();
    expect(tag()).toBeNull();
  });
});
