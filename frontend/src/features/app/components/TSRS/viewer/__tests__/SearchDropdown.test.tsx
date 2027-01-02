/** The searchable menu: by mouse, by keyboard, and what it says when there is nothing to choose. */
import { useState, type ComponentProps } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubMotion } from '@/test/motion';
import { onTouchScreen } from '@/test/touch';
import { SearchDropdown } from '../SearchDropdown';
import { stubScrolling } from './support';

const OPTIONS = [
  { id: 'atlas', name: 'Atlas', sub: '5 members · 16 shared' },
  { id: 'birch', name: 'Birch', sub: '4 members' },
  { id: 'cedar', name: 'Cedar', sub: '5 members' },
];
const onChange = vi.fn();

function Menu(props: Partial<ComponentProps<typeof SearchDropdown>>) {
  const [value, setValue] = useState('birch');
  return (
    <>
      <SearchDropdown
        label="Team"
        options={OPTIONS}
        value={value}
        onChange={(id) => {
          onChange(id);
          setValue(id);
        }}
        {...props}
      />
      <button type="button">After</button>
    </>
  );
}
const trigger = (name = 'Team: Birch') => screen.getByRole('button', { name });
const list = () => screen.queryByRole('listbox', { name: 'Team' });
const rows = () => within(list()!).getAllByRole('option').map((o) => o.textContent);
/** The row the keys are on, as the field with the focus says it. */
const current = () => document.getElementById(document.activeElement!.getAttribute('aria-activedescendant')!)?.textContent;

beforeEach(() => {
  vi.clearAllMocks();
  stubScrolling();
});

it('opens on the chosen row with the search field focused, and closes on a choice', async () => {
  const user = userEvent.setup();
  const onOpen = vi.fn();
  render(<Menu onOpen={onOpen} />);
  expect(trigger()).toHaveAttribute('aria-expanded', 'false');
  await user.click(trigger());
  expect(onOpen).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('combobox', { name: 'Search Team' })).toHaveFocus();
  expect(current()).toBe('Birch 4 members');
  expect(screen.getByRole('option', { name: 'Birch 4 members' })).toHaveAttribute('aria-selected', 'true');

  await user.click(screen.getByRole('option', { name: 'Atlas 5 members · 16 shared' }));
  expect(onChange).toHaveBeenCalledWith('atlas');
  expect(list()).not.toBeInTheDocument();
  expect(trigger('Team: Atlas')).toHaveFocus();
});

describe('from the keyboard', () => {
  it('the arrows go round the rows and Enter chooses', async () => {
    const user = userEvent.setup();
    render(<Menu />);
    trigger().focus();
    await user.keyboard('{Enter}{ArrowDown}');
    expect(current()).toBe('Cedar 5 members');
    await user.keyboard('{ArrowDown}');
    expect(current()).toBe('Atlas 5 members · 16 shared');
    await user.keyboard('{ArrowUp}');
    expect(current()).toBe('Cedar 5 members');
    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenCalledWith('cedar');
    expect(trigger('Team: Cedar')).toHaveFocus();
  });

  it('they work without a search field too', async () => {
    const user = userEvent.setup();
    render(<Menu searchable={false} />);
    await user.click(trigger());
    expect(list()).toHaveFocus();
    await user.keyboard('{ArrowDown}{Enter}');
    expect(onChange).toHaveBeenCalledWith('cedar');
  });

  it('Esc closes it, keeps the choice, and goes no further', async () => {
    const user = userEvent.setup();
    const outside = vi.fn();
    document.addEventListener('keydown', outside);
    try {
      render(<Menu />);
      await user.click(trigger());
      await user.keyboard('{Escape}');
      expect(list()).not.toBeInTheDocument();
      expect(trigger()).toHaveFocus();
      expect(outside).not.toHaveBeenCalled();
      await user.keyboard('{Escape}');
      expect(outside).toHaveBeenCalledTimes(1);
    } finally {
      document.removeEventListener('keydown', outside);
    }
  });

  it('tabbing out closes it', async () => {
    const user = userEvent.setup();
    render(<Menu />);
    await user.click(trigger());
    await user.tab();
    expect(screen.getByRole('button', { name: 'After' })).toHaveFocus();
    expect(list()).not.toBeInTheDocument();
  });
});

it('a press outside closes it', async () => {
  const user = userEvent.setup();
  render(<Menu />);
  await user.click(trigger());
  await user.click(document.body);
  expect(list()).not.toBeInTheDocument();
});

describe('while it leaves', () => {
  let motion: ReturnType<typeof stubMotion>;
  beforeEach(() => {
    motion = stubMotion();
  });
  afterEach(() => motion.restore());
  const panel = () => document.querySelector('.tsrv-dd__popover');

  it.each<[string, (user: ReturnType<typeof userEvent.setup>) => Promise<void>, () => Element]>([
    ['Esc', (user) => user.keyboard('{Escape}'), () => trigger()],
    ['a choice', (user) => user.click(screen.getByRole('option', { name: /^Cedar/ })), () => trigger('Team: Cedar')],
    ['Tab', (user) => user.tab(), () => screen.getByRole('button', { name: 'After' })],
    ['a press outside', (user) => user.click(document.body), () => document.body],
  ])('after %s it is inert and keeps its rows, and the focus is where it goes', async (_, leave, focused) => {
    const user = userEvent.setup();
    render(<Menu />);
    await user.click(trigger());
    expect(screen.getByRole('combobox')).toHaveFocus();
    await motion.finish();
    await leave(user);
    expect(panel()).toHaveClass('gt-popover--leaving');
    expect(panel()).toHaveAttribute('inert');
    expect(panel()!.querySelectorAll('[role="option"]')).toHaveLength(3);
    expect(focused()).toHaveFocus();
    await motion.finish();
    expect(panel()).toBeNull();
  });

  it('opened again, it is whole and has the focus', async () => {
    const user = userEvent.setup();
    render(<Menu />);
    await user.click(trigger());
    await user.keyboard('zebra{Escape}');
    await user.click(trigger());
    expect(panel()).not.toHaveAttribute('inert');
    expect(rows()).toHaveLength(3);
    expect(screen.getByRole('combobox')).toHaveFocus();
  });
});

describe('searching', () => {
  it('looks in both lines, and Enter takes the first of what is left', async () => {
    const user = userEvent.setup();
    render(<Menu />);
    await user.click(trigger());
    await user.keyboard('5 MEM');
    expect(rows()).toEqual(['Atlas 5 members · 16 shared', 'Cedar 5 members']);
    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenCalledWith('atlas');
  });

  it('says when nothing is found, and Enter then does nothing', async () => {
    const user = userEvent.setup();
    render(<Menu />);
    await user.click(trigger());
    await user.keyboard('zebra{ArrowDown}{Enter}');
    expect(screen.getByRole('status')).toHaveTextContent('No results');
    expect(onChange).not.toHaveBeenCalled();
    await user.clear(screen.getByRole('combobox'));
    expect(rows()).toHaveLength(3);
  });

  it('starts afresh each time', async () => {
    const user = userEvent.setup();
    render(<Menu />);
    await user.click(trigger());
    await user.keyboard('zebra{Escape}');
    await user.click(trigger());
    expect(rows()).toHaveLength(3);
  });
});

it('without any options it says why, beside its filter and message', async () => {
  const user = userEvent.setup();
  render(
    <Menu
      options={[]}
      valueName="Birch"
      emptyText="No team has shared text."
      filter={<button type="button">With shared text</button>}
      message={<p role="alert">Some teams couldn't be compared.</p>}
    />,
  );
  await user.click(trigger());
  expect(screen.getByText('No team has shared text.')).toHaveAttribute('role', 'status');
  expect(screen.getByRole('button', { name: 'With shared text' })).toBeInTheDocument();
  expect(screen.getByRole('alert')).toBeInTheDocument();
});

it('disabled, it says what it waits for and doesn’t open', async () => {
  const user = userEvent.setup();
  render(<Menu disabled value="" placeholder="Loading…" />);
  expect(trigger('Team: Loading…')).toBeDisabled();
  await user.click(trigger('Team: Loading…'));
  expect(list()).not.toBeInTheDocument();
});

it('opens on the list on a touch screen, where the keys still work', async () => {
  onTouchScreen();
  const user = userEvent.setup();
  render(<Menu />);
  await user.click(trigger());
  expect(list()).toHaveFocus();
  expect(current()).toBe('Birch 4 members');
  await user.keyboard('{ArrowDown}{Enter}');
  expect(onChange).toHaveBeenCalledWith('cedar');
});
