import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it } from 'vitest';
import { useSidebarGroups, type SidebarGroupsOptions } from '../useSidebarGroups';

beforeEach(() => sessionStorage.clear());

const options = (given: Partial<SidebarGroupsOptions> = {}): SidebarGroupsOptions => ({ userId: 'ann', start: [], ready: true, ...given });
const show = (given?: Partial<SidebarGroupsOptions>) =>
  renderHook((props: SidebarGroupsOptions) => useSidebarGroups(props), { initialProps: options(given) });
const open = ({ result }: ReturnType<typeof show>) => ['classes', 'team', 'coursework'].filter((id) => result.current.isOpen(id));

it('shows where it would start until the role is known, and starts there once', () => {
  const groups = show({ start: ['team'], ready: false });
  expect(open(groups)).toEqual(['team']);
  groups.rerender(options({ start: ['coursework'], ready: false })); // the role puts the page in another group
  expect(open(groups)).toEqual(['coursework']);
  groups.rerender(options({ start: ['coursework'] }));
  groups.rerender(options({ start: ['classes'] })); // another page
  expect(open(groups)).toEqual(['coursework']);
});

it('starts with none open on a page in no group, and stays so', () => {
  const groups = show({ start: [] });
  groups.rerender(options({ start: ['team'] }));
  expect(open(groups)).toEqual([]);
});

it('opens and closes one group and leaves the others', () => {
  const groups = show({ start: ['team'] });
  act(() => {
    groups.result.current.toggle('classes');
    groups.result.current.toggle('coursework');
  });
  expect(open(groups)).toEqual(['classes', 'team', 'coursework']);
  act(() => groups.result.current.toggle('team'));
  expect(open(groups)).toEqual(['classes', 'coursework']);
});

it('lets a click before the role is known decide the start', () => {
  const groups = show({ start: ['team'], ready: false });
  act(() => groups.result.current.toggle('classes'));
  groups.rerender(options({ start: ['coursework'] }));
  expect(open(groups)).toEqual(['classes', 'team']);
});

it('comes back after a reload as it was left, with none open too', () => {
  const before = show({ start: ['team'] });
  act(() => before.result.current.toggle('team'));
  before.unmount();
  expect(open(show({ start: ['team'] }))).toEqual([]);
});

it('keeps the start itself, so a reload on another page does not start again', () => {
  show({ start: ['team'] }).unmount();
  expect(open(show({ start: ['coursework'] }))).toEqual(['team']);
});

it('keeps nothing before the start is decided', () => {
  show({ start: ['team'], ready: false }).unmount();
  expect(open(show({ start: ['coursework'] }))).toEqual(['coursework']);
});

it("does not show one person another's", () => {
  show({ start: ['team'] }).unmount();
  expect(open(show({ userId: 'ben', start: [] }))).toEqual([]);
});
