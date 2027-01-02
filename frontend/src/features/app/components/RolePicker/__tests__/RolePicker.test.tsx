import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MAX_ROLES, ROLE_OPTIONS } from '../../../lookingForRoles';
import RolePicker from '../RolePicker';

const onChange = vi.fn();

function Panel({ initial = [] }: { initial?: string[] }) {
  const [roles, setRoles] = useState(initial);
  return (
    <RolePicker
      roles={roles}
      onChange={(next) => {
        onChange(next);
        setRoles(next);
      }}
    />
  );
}

function open(initial?: string[]) {
  onChange.mockClear();
  render(<Panel initial={initial} />);
  return userEvent.setup();
}

const chip = (name: string) => screen.getByRole('button', { name });
const field = () => screen.getByRole('textbox', { name: 'Add your own' });
const own = () => within(screen.getByRole('list', { name: 'Your own roles' })).getAllByRole('listitem').map((li) => li.textContent);
const ids = ROLE_OPTIONS.map(({ id }) => id);

describe('RolePicker', () => {
  it('offers every listed role, and a press chooses it or takes it back', async () => {
    const user = open();
    const group = screen.getByRole('group', { name: 'Looking for' });
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual(ROLE_OPTIONS.map(({ label }) => label));

    await user.click(chip('Mobile Engineer'));
    expect(chip('Mobile Engineer')).toHaveAttribute('aria-pressed', 'true');
    expect(onChange).toHaveBeenLastCalledWith(['mobile']);
    await user.click(chip('Mobile Engineer'));
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it('adds a typed label, trimmed, with Enter or the button, and keeps the field ready for the next', async () => {
    const user = open(['frontend']);
    await user.type(field(), '  Sound Designer {Enter}');
    expect(onChange).toHaveBeenLastCalledWith(['frontend', 'Sound Designer']);
    expect(field()).toHaveValue('');

    await user.type(field(), 'Biologist');
    await user.click(chip('Add your own role'));
    expect(own()).toEqual(['Sound Designer', 'Biologist']);
    expect(field()).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('3 of 10 chosen');
  });

  it.each([
    ['  qa / TESTING ', 'qa'],
    ['designer', 'designer'],
  ])('chooses the listed role when %j is typed, not a twin of it', async (typed, id) => {
    const user = open();
    await user.type(field(), `${typed}{Enter}`);
    expect(onChange).toHaveBeenLastCalledWith([id]);
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('keeps a role typed again, in any case, once', async () => {
    const user = open(['Biologist', 'security']);
    await user.type(field(), 'BIOLOGIST{Enter}');
    await user.type(field(), 'Security{Enter}');
    expect(onChange).not.toHaveBeenCalled();
    expect(own()).toEqual(['Biologist']);
    expect(field()).toHaveValue('');
  });

  it('removes a label of your own and puts focus on the field', async () => {
    const user = open(['Biologist', 'security', 'Poet']);
    await user.click(chip('Remove Biologist'));
    expect(onChange).toHaveBeenLastCalledWith(['security', 'Poet']);
    expect(field()).toHaveFocus();
  });

  it.each([
    ['A', 'Use 2 to 40 characters'],
    ['x'.repeat(41), 'Use 2 to 40 characters'],
    ['Sound\tDesigner', 'Use plain text, without tabs or line breaks'],
  ])('refuses %j under the field, until it is changed', async (typed, words) => {
    const user = open();
    await user.click(field());
    await user.paste(typed);
    await user.keyboard('{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent(words);
    expect(field()).toHaveAccessibleDescription(expect.stringContaining(words));
    expect(field()).toHaveValue(typed);
    expect(onChange).not.toHaveBeenCalled();
    await user.type(field(), 'b');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('counts characters as the API does, not the halves of an emoji', async () => {
    const user = open();
    await user.click(field());
    await user.paste('🎮');
    await user.keyboard('{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent('Use 2 to 40 characters');
  });

  it('stops at the limit, says so, and goes on once one is removed', async () => {
    const user = open([...ids.slice(0, MAX_ROLES - 2), 'Poet']);
    await user.click(chip('Security'));
    expect(screen.getByRole('status')).toHaveTextContent('10 of 10 chosen. Remove one to add another.');
    expect(chip('Technical Writer')).toBeDisabled();
    expect(chip('Security')).toBeEnabled();
    await user.type(field(), 'Biologist{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent('Remove a role first: a project can have 10');

    await user.click(chip('Remove Poet'));
    expect(chip('Technical Writer')).toBeEnabled();
    await user.keyboard('{Enter}'); // the label is still in the field
    expect(own()).toEqual(['Biologist']);
  });

  it('works with the keyboard alone', async () => {
    const user = open();
    await user.tab();
    await user.keyboard(' ');
    expect(onChange).toHaveBeenLastCalledWith(['frontend']);
    field().focus();
    await user.keyboard('Poet{Enter}');
    await user.tab({ shift: true });
    expect(chip('Remove Poet')).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenLastCalledWith(['frontend']);
  });
});
