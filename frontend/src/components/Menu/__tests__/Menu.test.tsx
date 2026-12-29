import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Tag } from 'lucide-react';
import { cssRules } from '@/test/cssRules';
import { Popover } from '../../Popover/Popover';
import { Menu, MenuGroup, MenuItem, MenuSeparator } from '../Menu';

describe('Menu', () => {
  it('focuses the first item and moves with the arrow keys, wrapping', async () => {
    render(
      <Menu ariaLabel="Actions" autoFocus>
        <MenuItem>One</MenuItem>
        <MenuItem checked={false}>Two</MenuItem>
      </Menu>,
    );
    expect(screen.getByRole('menuitem', { name: 'One' })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitemcheckbox', { name: 'Two' })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'One' })).toHaveFocus();
  });

  it('exposes checkable rows as menuitemcheckbox with their state', () => {
    render(
      <Menu ariaLabel="Labels">
        <MenuItem checked>backend</MenuItem>
        <MenuItem checked={false}>bug</MenuItem>
      </Menu>,
    );
    expect(screen.getByRole('menuitemcheckbox', { name: 'backend' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('menuitemcheckbox', { name: 'bug' })).toHaveAttribute('aria-checked', 'false');
  });

  it('exposes single-choice rows as menuitemradio with their state, in the arrow-key path', async () => {
    render(
      <Menu ariaLabel="Sprints" autoFocus>
        <MenuItem radio checked={false}>Sprint 1</MenuItem>
        <MenuItem radio checked>Sprint 2</MenuItem>
      </Menu>,
    );
    expect(screen.getByRole('menuitemradio', { name: 'Sprint 1' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('menuitemradio', { name: 'Sprint 2' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('menuitemradio', { name: 'Sprint 1' })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitemradio', { name: 'Sprint 2' })).toHaveFocus();
  });

  it('opens on the checked row with autoFocus="checked"', () => {
    render(
      <Menu ariaLabel="Sprints" autoFocus="checked">
        <MenuItem radio checked={false}>Sprint 1</MenuItem>
        <MenuItem radio checked>Sprint 2</MenuItem>
        <MenuItem radio checked={false}>Sprint 3</MenuItem>
      </Menu>,
    );
    expect(screen.getByRole('menuitemradio', { name: 'Sprint 2' })).toHaveFocus();
  });

  it('marks a checkable row without an icon in a check slot, so its state is not colour alone', () => {
    render(
      <Menu ariaLabel="Labels">
        <MenuItem checked>backend</MenuItem>
        <MenuItem checked={false}>bug</MenuItem>
        <MenuItem checked icon={<Tag size={16} aria-hidden="true" />}>design</MenuItem>
        <MenuItem>Rename</MenuItem>
      </Menu>,
    );
    const slotOf = (row: HTMLElement) => row.querySelector('.gt-menu__check');
    const checked = screen.getByRole('menuitemcheckbox', { name: 'backend' });
    expect(slotOf(checked)?.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    // An unchecked row keeps the empty slot, so the labels stay aligned.
    expect(slotOf(screen.getByRole('menuitemcheckbox', { name: 'bug' }))).toBeEmptyDOMElement();
    // A row with an icon shows its state on the icon, and an action row has no state.
    expect(slotOf(screen.getByRole('menuitemcheckbox', { name: 'design' }))).toBeNull();
    expect(slotOf(screen.getByRole('menuitem', { name: 'Rename' }))).toBeNull();
  });

  it('gives each row 44px on phones', () => {
    render(<Menu ariaLabel="Actions"><MenuItem>One</MenuItem></Menu>);
    const [phone] = cssRules('.gt-menu__item', 'max-width: 767px');
    expect(phone.getPropertyValue('min-height')).toBe('44px');
  });

  it('opens on the first item with autoFocus="checked" when no row is checked', () => {
    render(
      <Menu ariaLabel="Sprints" autoFocus="checked">
        <MenuItem radio checked={false}>Sprint 1</MenuItem>
        <MenuItem radio checked={false}>Sprint 2</MenuItem>
      </Menu>,
    );
    expect(screen.getByRole('menuitemradio', { name: 'Sprint 1' })).toHaveFocus();
  });

  it('leaves Esc to the Popover around it, whose onClose closes the menu', async () => {
    const popoverClose = vi.fn();
    const menuClose = vi.fn();
    render(
      <Popover open onClose={popoverClose} padded={false} anchor={<button>Open</button>}>
        <Menu ariaLabel="Actions" autoFocus onClose={menuClose}><MenuItem>One</MenuItem></Menu>
      </Popover>,
    );
    expect(screen.getByRole('menuitem', { name: 'One' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(popoverClose).toHaveBeenCalledTimes(1);
    expect(menuClose).not.toHaveBeenCalled();
  });
});

describe('MenuGroup', () => {
  const schoolMenu = () =>
    render(
      <Menu ariaLabel="Profile" autoFocus>
        <MenuGroup label="School">
          <MenuItem radio checked>İstinye University</MenuItem>
          <MenuItem radio checked={false}>UC Santa Cruz</MenuItem>
        </MenuGroup>
        <MenuSeparator />
        <MenuItem>Settings</MenuItem>
      </Menu>,
    );

  it('is a group named by its visible label, holding its radio rows', () => {
    schoolMenu();
    const group = screen.getByRole('group', { name: 'School' });
    expect(group).toHaveClass('gt-menu__group');
    expect(within(group).getAllByRole('menuitemradio').map((row) => row.textContent)).toEqual([
      'İstinye University',
      'UC Santa Cruz',
    ]);
    expect(within(group).getByText('School')).toHaveClass('gt-menu__heading');
  });

  it('keeps its rows in the arrow-key path and skips the label', async () => {
    schoolMenu();
    expect(screen.getByRole('menuitemradio', { name: 'İstinye University' })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitemradio', { name: 'UC Santa Cruz' })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Settings' })).toHaveFocus();
    await userEvent.keyboard('{ArrowUp}{ArrowUp}');
    expect(screen.getByRole('menuitemradio', { name: 'İstinye University' })).toHaveFocus();
  });
});

describe('MenuItem trailing', () => {
  it('renders the marker after the label, in its own slot, and leaves the name alone when hidden', () => {
    render(
      <Menu ariaLabel="Profile">
        <MenuItem trailing={<span aria-hidden="true">New</span>}>What&apos;s new</MenuItem>
        <MenuItem>Settings</MenuItem>
      </Menu>,
    );
    const row = screen.getByRole('menuitem', { name: "What's new" });
    const slot = row.querySelector('.gt-menu__trailing');
    expect(slot).toHaveTextContent('New');
    expect(row.querySelector('.gt-menu__label')?.nextElementSibling).toBe(slot);
    expect(screen.getByRole('menuitem', { name: 'Settings' }).querySelector('.gt-menu__trailing')).toBeNull();
  });
});

describe('MenuItem description', () => {
  it('describes the row, after what the caller describes it by, and stays out of its name', () => {
    render(
      <>
        <p id="limit">One per form.</p>
        <Menu ariaLabel="Add a block">
          <MenuItem description="A heading over the questions below it">Section</MenuItem>
          <MenuItem description="Hours, from 0 to 60" aria-describedby="limit">Number</MenuItem>
        </Menu>
      </>,
    );
    const row = screen.getByRole('menuitem', { name: 'Section' });
    expect(row).toHaveAccessibleDescription('A heading over the questions below it');
    expect(within(row).getByText('A heading over the questions below it')).toBeVisible();
    expect(screen.getByRole('menuitem', { name: 'Number' })).toHaveAccessibleDescription('One per form. Hours, from 0 to 60');
  });

  it('leaves a plain row the markup it had, beside a described one too', () => {
    render(
      <Menu ariaLabel="Task actions">
        <MenuItem icon={<i />} shortcut="E">Edit</MenuItem>
        <MenuItem description="It stays in the archive">Archive</MenuItem>
      </Menu>,
    );
    expect(screen.getByRole('menuitem', { name: 'Edit E' }).outerHTML).toBe(
      '<button type="button" role="menuitem" class="gt-menu__item"><span class="gt-menu__icon"><i></i></span>' +
        '<span class="gt-menu__label">Edit</span><span class="gt-menu__shortcut">E</span></button>',
    );
  });

  it('grows the described row alone', () => {
    render(<Menu ariaLabel="Actions"><MenuItem description="Two lines">One</MenuItem></Menu>);
    expect(screen.getByRole('menuitem')).toHaveClass('gt-menu__item--described');
    expect(cssRules('.gt-menu__item--described')[0].getPropertyValue('height')).toBe('auto');
    expect(cssRules('.gt-menu__item')[0].getPropertyValue('height')).toBe('32px');
  });
});
