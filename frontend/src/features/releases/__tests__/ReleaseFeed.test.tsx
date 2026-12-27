import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { collectReleases, RELEASES } from '../releaseNotes';
import ReleaseFeed from '../components/ReleaseFeed';

// The brief's three sample releases, through the real parser.
const SAMPLE = collectReleases({
  './notes/0.92.0.md': [
    '---', 'date: 2026-11-05', '---', '',
    '## New', '',
    "- **Final review sign-up.** Product Owners book their team's final review slot.",
    '- Instructors post one-hour slots for the class.', '',
    '## Improved', '',
    "- The scrum board's sprint picker shows each sprint's dates.",
    '- The [help center](/app/help-center) walks you through booking a slot.', '',
    '## Fixed', '',
    "- A `?` no longer shows in place of a member's avatar.", '',
  ].join('\n'),
  './notes/0.91.1.md': [
    '---', 'date: 2026-10-28', '---', '',
    '## Fixed', '',
    '- Picking a school in the profile menu keeps you on the page you were on.', '',
  ].join('\n'),
  './notes/0.91.0.md': [
    '---', 'date: 2026-10-23', '---', '',
    '## New', '',
    "- **What's new.** Release notes for every version.", '',
    '## Improved', '',
    '- Pages open faster.', '',
  ].join('\n'),
});

const entries = () => screen.getAllByRole('article');
const tab = (name: string) => screen.getByRole('tab', { name });
const versions = () => entries().map((entry) => within(entry).getByText(/^\d+\.\d+\.\d+$/).textContent);
const markedNew = () =>
  entries()
    .filter((entry) => within(entry).queryByText('New', { selector: '.gt-badge' }))
    .map((entry) => within(entry).getByText(/^\d+\.\d+\.\d+$/).textContent);

describe('ReleaseFeed', () => {
  it('lists the releases newest first, each headed by its date, with its version', () => {
    render(<ReleaseFeed releases={SAMPLE} lastSeen="0.92.0" />);
    const [first, second] = entries();
    expect(entries()).toHaveLength(2);
    expect(within(first).getByRole('heading', { level: 3 })).toHaveTextContent('November 5, 2026');
    expect(within(first).getByText('0.92.0')).toHaveClass('gt-release__version');
    expect(within(second).getByRole('heading', { level: 3 })).toHaveTextContent('October 23, 2026');
    expect(within(second).getByText('0.91.0')).toBeInTheDocument();
    expect(within(first).getByRole('heading', { level: 3 }).querySelector('time')).toHaveAttribute('datetime', '2026-11-05');
  });

  it('has three tabs, New, Improved and Fixes, and shows one kind of change at a time', async () => {
    const user = userEvent.setup();
    render(<ReleaseFeed releases={SAMPLE} lastSeen="0.92.0" />);
    expect(within(screen.getByRole('tablist', { name: 'Kinds of change' })).getAllByRole('tab').map((t) => t.textContent)).toEqual([
      'New', 'Improved', 'Fixes',
    ]);
    expect(tab('New')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel', { name: 'New' })).toHaveTextContent('Final review sign-up.');
    expect(screen.queryByText(/sprint picker/)).not.toBeInTheDocument();

    await user.click(tab('Improved'));
    expect(screen.getByRole('tabpanel', { name: 'Improved' })).toHaveTextContent('sprint picker');
    expect(screen.queryByText('Final review sign-up.')).not.toBeInTheDocument();

    await user.keyboard('{ArrowRight}');
    expect(tab('Fixes')).toHaveFocus();
    expect(screen.getByRole('tabpanel', { name: 'Fixes' })).toHaveTextContent('Picking a school');
  });

  it('leaves out of a tab each release with nothing of its kind', async () => {
    render(<ReleaseFeed releases={SAMPLE} lastSeen="0.92.0" />);
    expect(versions()).toEqual(['0.92.0', '0.91.0']);
    await userEvent.click(tab('Fixes'));
    expect(versions()).toEqual(['0.92.0', '0.91.1']);
  });

  it('opens on the first kind the newest release has', () => {
    render(<ReleaseFeed releases={SAMPLE.slice(1)} lastSeen={null} />);
    expect(tab('Fixes')).toHaveAttribute('aria-selected', 'true');
    expect(versions()).toEqual(['0.91.1']);
  });

  it('turns off a tab that no release fills', () => {
    render(<ReleaseFeed releases={SAMPLE.slice(1, 2)} lastSeen={null} />);
    expect(tab('New')).toBeDisabled();
    expect(tab('Improved')).toBeDisabled();
    expect(tab('Fixes')).toBeEnabled();
  });

  it('goes back to the top of the list when the tab changes', async () => {
    const top = vi.fn();
    render(<ReleaseFeed releases={SAMPLE} lastSeen={null} />);
    document.querySelector<HTMLElement>('.gt-release-feed')!.scrollIntoView = top;
    await userEvent.click(tab('Improved'));
    expect(top).toHaveBeenCalledWith({ block: 'start' });
  });

  it('marks the releases newer than the one last seen, in every tab', async () => {
    const { unmount } = render(<ReleaseFeed releases={SAMPLE} lastSeen="0.91.0" />);
    expect(markedNew()).toEqual(['0.92.0']);
    await userEvent.click(tab('Fixes'));
    expect(markedNew()).toEqual(['0.92.0', '0.91.1']);
    unmount();
    render(<ReleaseFeed releases={SAMPLE} lastSeen="0.92.0" />);
    expect(markedNew()).toEqual([]);
  });

  it('marks only the newest release on a first visit', () => {
    render(<ReleaseFeed releases={SAMPLE} lastSeen={null} />);
    expect(markedNew()).toEqual(['0.92.0']);
    const marker = within(entries()[0]).getByText('New', { selector: '.gt-badge' });
    expect(marker).toHaveClass('gt-badge--info', 'gt-badge--sm', 'gt-release__marker');
  });

  it('renders inline code, and opens links in a new tab', async () => {
    render(<ReleaseFeed releases={SAMPLE} lastSeen="0.92.0" />);
    await userEvent.click(tab('Improved'));
    expect(screen.getByRole('link', { name: 'help center' })).toHaveAttribute('target', '_blank');
    await userEvent.click(tab('Fixes'));
    expect(screen.getByText('?').tagName).toBe('CODE');
  });

  it('follows the dark modal with tone="dark"', () => {
    const { container, rerender } = render(<ReleaseFeed releases={SAMPLE} lastSeen={null} />);
    expect(container.firstElementChild).toHaveClass('gt-release-feed');
    expect(container.firstElementChild).not.toHaveClass('gt-release-feed--dark');
    rerender(<ReleaseFeed releases={SAMPLE} lastSeen={null} tone="dark" />);
    expect(container.firstElementChild).toHaveClass('gt-release-feed', 'gt-release-feed--dark');
  });

  it('shows the empty state when there is no release', () => {
    render(<ReleaseFeed releases={[]} lastSeen={null} />);
    expect(screen.getByRole('heading', { level: 3, name: 'No release notes yet' })).toBeInTheDocument();
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  });

  it("reads the notes folder by default", () => {
    render(<ReleaseFeed lastSeen={null} />);
    const kind = RELEASES[0].sections[0].kind;
    expect(versions()).toEqual(RELEASES.filter((r) => r.sections.some((s) => s.kind === kind)).map((r) => r.version));
    expect(versions()[0]).toBe(RELEASES[0].version);
  });
});
