import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { stubMotion } from '@/test/motion';

const taught = (id: string, name: string) => ({
  id, name, created_by: 'me', created_at: '', status: 'active', my_role: 'instructor', institution: null,
});
const context = vi.hoisted(() => ({ visibleClasses: [] as unknown[], setSelectedClass: vi.fn() }));
const getClassStatus = vi.hoisted(() => () => 'active');
vi.mock('@/lib/classContext', () => ({
  useClass: () => ({ selectedClass: null, visibleClasses: context.visibleClasses, setSelectedClass: context.setSelectedClass, getClassStatus }),
  useSelectedClassRole: () => 'instructor',
}));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ canCreateClasses: false }) }));
const api = vi.hoisted(() => ({ getClassesAttentionSummary: vi.fn(), getInstitutions: vi.fn(() => Promise.resolve([])) }));
vi.mock('@/lib/api', () => ({ api }));
vi.mock('@features/schedule/components/HomeScheduleCard', () => ({ HomeScheduleCard: () => null }));

import InstructorHomeDashboard from '../InstructorHomeDashboard';

const summary = (...ids: string[]) => ({
  classes: ids.map((class_id) => ({ class_id, roster_uploaded_at: null, not_on_roster: 0 })),
});
const Path = () => <output>{useLocation().pathname}</output>;
const tree = () => <MemoryRouter><InstructorHomeDashboard /><Path /></MemoryRouter>;
const dismiss = (name: string) => screen.getByRole('button', { name: `Dismiss alert for ${name}` });

let motion: ReturnType<typeof stubMotion>;
beforeEach(() => {
  localStorage.clear();
  context.visibleClasses = [taught('a', 'SE 101'), taught('b', 'SE 102')];
  api.getClassesAttentionSummary.mockReset();
  api.getClassesAttentionSummary.mockResolvedValue(summary('a', 'b'));
  motion = stubMotion();
});
afterEach(() => motion.restore());

it('arrives once, and stays on show while a class refresh reads it again, even one that fails', async () => {
  const { rerender } = render(tree());
  await screen.findByRole('button', { name: 'Dismiss alert for SE 101' });
  expect(motion.played.filter(({ el }) => el.matches('.instructor-home__alert'))).toHaveLength(2);
  motion.played.length = 0;

  api.getClassesAttentionSummary.mockRejectedValue(new Error('no'));
  context.visibleClasses = [...context.visibleClasses];
  rerender(tree());
  expect(dismiss('SE 101')).toBeInTheDocument();
  await act(async () => {});
  expect(api.getClassesAttentionSummary).toHaveBeenCalledTimes(2);
  expect(dismiss('SE 101')).toBeInTheDocument();
  expect(motion.played).toHaveLength(0);
});

it('folds a dismissed alert away, passes the focus on, and shows the all-clear after the last one', async () => {
  render(tree());
  await screen.findByRole('button', { name: 'Dismiss alert for SE 101' });
  await motion.finish();
  const first = dismiss('SE 101');
  first.focus();
  fireEvent.click(first);
  expect(first.closest('[inert]')).not.toBeNull();
  expect(dismiss('SE 102')).toHaveFocus();
  await motion.finish();
  expect(first).not.toBeInTheDocument();

  fireEvent.click(dismiss('SE 102'));
  expect(screen.getByRole('heading', { name: 'Needs Attention' })).toHaveFocus();
  expect(screen.queryByText('All caught up')).not.toBeInTheDocument();
  await motion.finish();
  expect(screen.getByText('All caught up')).toBeInTheDocument();
});

it('opens the roster of the class an alert is about', async () => {
  render(tree());
  await screen.findByRole('button', { name: 'Dismiss alert for SE 102' });
  fireEvent.click(screen.getByRole('button', { name: /^SE 102/ }));
  expect(context.setSelectedClass).toHaveBeenCalledWith(expect.objectContaining({ id: 'b' }));
  expect(screen.getByText('/app/roster')).toBeInTheDocument();
});

it('shows the alerts of a class again once there is one to teach again', async () => {
  const { rerender } = render(tree());
  await screen.findByRole('button', { name: 'Dismiss alert for SE 101' });
  const classes = context.visibleClasses;
  context.visibleClasses = [];
  rerender(tree());
  await motion.finish();
  expect(screen.getByText('All caught up')).toBeInTheDocument();
  context.visibleClasses = classes;
  rerender(tree());
  expect(await screen.findByRole('button', { name: 'Dismiss alert for SE 101' })).toBeInTheDocument();
});
