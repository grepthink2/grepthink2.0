import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Class, ClassRole } from '@/lib/classContext';
import { stubMotion } from '@/test/motion';
import { Where } from '@/test/Where';

const state = vi.hoisted(() => ({
  canCreateClasses: true,
  previewing: false,
  role: 'instructor' as ClassRole | null | undefined,
  unread: 0,
  ctx: {
    sidebarClasses: [] as Class[],
    selectedClass: null as Class | null,
    setSelectedClass: vi.fn(),
    showSchoolSwitcher: false,
    loaded: true,
  },
}));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ canCreateClasses: state.canCreateClasses }) }));
vi.mock('@/lib/previewContext', () => ({ usePreview: () => ({ isPreviewing: state.previewing }) }));
vi.mock('@/lib/classContext', () => ({
  useClass: () => state.ctx,
  useSelectedClassRole: () => state.role,
}));
vi.mock('@features/messages/hooks/useUnreadTotal', () => ({ useUnreadTotal: () => state.unread }));

import { openClassSelector } from '@/lib/openClassSelector';
import Sidebar from '../Sidebar';
import { SIDEBAR_HOVER } from '../../../config/sidebar';

const UCSC = { id: 'ucsc', name: 'UC Santa Cruz', slug: 'ucsc' };

function cls(id: string, name: string, my_role: ClassRole): Class {
  return {
    id,
    name,
    course_code: `${name.toUpperCase()}-CODE`,
    created_by: my_role === 'instructor' ? 'me' : 'prof',
    created_at: '2026-01-01',
    my_role,
    institution: UCSC,
  };
}

const taught = cls('alpha', 'Alpha', 'instructor');
const assisted = cls('beta', 'Beta', 'ta');

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Sidebar />
      <Routes>
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

const openClassSwitcher = () => fireEvent.click(screen.getByRole('button', { name: /^Alpha/ }));
const group = (title: string) => screen.getByRole('button', { name: title });
const press = (...titles: string[]) => titles.forEach((title) => fireEvent.click(group(title)));
/** The titles of the open groups, top to bottom. */
const openGroups = () => screen.queryAllByRole('button', { expanded: true }).map((el) => el.textContent);

beforeAll(() => {
  // jsdom has no matchMedia; the sidebar reads it for the mobile breakpoint.
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }),
  });
});

beforeEach(() => {
  state.canCreateClasses = true;
  state.previewing = false;
  state.role = 'instructor';
  state.unread = 0;
  state.ctx.sidebarClasses = [taught, assisted];
  state.ctx.selectedClass = taught;
  state.ctx.showSchoolSwitcher = false;
  state.ctx.setSelectedClass.mockReset();
});

describe('Sidebar', () => {
  it('shows the class items for your role in the selected class', () => {
    state.role = 'ta';
    state.ctx.selectedClass = assisted;
    renderAt('/app/home');
    press('Classes', 'TA Duties');
    expect(screen.queryByRole('heading', { name: 'Beta' })).not.toBeInTheDocument(); // the class tile names it
    expect(screen.getByText('Create Class')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'TA Duties' })).toBeInTheDocument();
    expect(screen.getByText('TSRs')).toBeInTheDocument();
    expect(screen.getByText('Final Reviews')).toBeInTheDocument();
    expect(screen.queryByText('Dashboard')).not.toBeInTheDocument();
  });

  it("shows a TA whose account can't create classes the student sidebar plus TA Duties", () => {
    state.canCreateClasses = false;
    state.role = 'ta';
    state.ctx.selectedClass = assisted;
    renderAt('/app/home');
    press('Classes', 'Team', 'TA Duties');
    expect(screen.getByText('Join Class')).toBeInTheDocument();
    expect(screen.queryByText('Create Class')).not.toBeInTheDocument();
    expect(screen.getByText('My Project')).toBeInTheDocument();
    expect(screen.getByText('TSRs')).toBeInTheDocument();
  });

  it("shows the account's usual class section while the classes load", () => {
    state.role = undefined;
    state.ctx.selectedClass = null;
    state.ctx.sidebarClasses = [];
    const { unmount } = renderAt('/app/home');
    expect(screen.getByText('Dashboard')).toBeInTheDocument();
    unmount();

    state.canCreateClasses = false;
    renderAt('/app/home');
    press('Team');
    expect(screen.getByText('My Project')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'TA Duties' })).not.toBeInTheDocument();
  });

  it('keeps Projects lit on a project page while the classes load', () => {
    state.role = undefined;
    state.ctx.selectedClass = null;
    renderAt('/app/projects/p1');
    expect(screen.getByText('Projects').closest('button')).toHaveClass('active');
  });

  it('shows the Main section of a student account while previewing your class as a student', () => {
    state.previewing = true;
    state.role = 'student'; // the previewed class shows as a student's
    renderAt('/app/home');
    press('Classes', 'Team');
    expect(screen.getByText('Join Class')).toBeInTheDocument();
    expect(screen.queryByText('Create Class')).not.toBeInTheDocument();
    expect(screen.getByText('My Project')).toBeInTheDocument();
  });

  it('hides the class section when no class is selected', () => {
    state.canCreateClasses = false;
    state.role = null;
    state.ctx.selectedClass = null;
    state.ctx.sidebarClasses = [];
    renderAt('/app/home');
    expect(screen.getByText('No class selected')).toBeInTheDocument();
    expect(screen.getByText('Join Class')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Team' })).not.toBeInTheDocument();
    expect(screen.queryByText('Dashboard')).not.toBeInTheDocument();
  });

  it('the event opens the class selector and focuses it, holding the rail open', () => {
    state.ctx.selectedClass = null;
    renderAt('/app/home');
    const selector = screen.getByRole('button', { name: 'No class selected' });
    expect(selector).toHaveAttribute('aria-expanded', 'false');

    act(() => openClassSelector());
    expect(selector).toHaveAttribute('aria-expanded', 'true');
    expect(selector).toHaveFocus();
    expect(screen.getByRole('menuitemradio', { name: /^Alpha/ })).toBeInTheDocument();
    expect(document.querySelector('.sidebar')).toHaveAttribute('data-expanded', 'true');
  });

  it("lands on your role's page after switching to a class where this page is not allowed", () => {
    renderAt('/app/dashboard');
    openClassSwitcher();
    fireEvent.click(screen.getByText('Beta'));
    expect(state.ctx.setSelectedClass).toHaveBeenCalledWith(assisted);
    expect(screen.getByTestId('where').textContent).toBe('/app/ta-meetings');
  });

  it('stays on a page the new class allows', () => {
    renderAt('/app/messages');
    openClassSwitcher();
    fireEvent.click(screen.getByText('Beta'));
    expect(state.ctx.setSelectedClass).toHaveBeenCalledWith(assisted);
    expect(screen.getByTestId('where').textContent).toBe('/app/messages');
  });

  it('stays put when you pick the class you are already in, even while previewing it', () => {
    // "View class as student" shows your own class as a student's; re-picking it ends nothing.
    state.role = 'student';
    renderAt('/app/my-project');
    openClassSwitcher();
    fireEvent.click(screen.getByText('ALPHA-CODE'));
    expect(state.ctx.setSelectedClass).toHaveBeenCalledWith(taught);
    expect(screen.getByTestId('where').textContent).toBe('/app/my-project');
  });

  it('captions the selected class with its school only when classes span schools', () => {
    const { unmount } = renderAt('/app/home');
    expect(screen.queryByText('UC Santa Cruz')).not.toBeInTheDocument();
    unmount();

    state.ctx.showSchoolSwitcher = true;
    renderAt('/app/home');
    expect(screen.getByText('UC Santa Cruz')).toBeInTheDocument();
  });

  it('labels each class with your role only when the list mixes roles', () => {
    const { unmount } = renderAt('/app/home');
    openClassSwitcher();
    expect(screen.getByText('Instructor')).toBeInTheDocument();
    expect(screen.getByText('TA')).toBeInTheDocument();
    unmount();

    state.ctx.sidebarClasses = [taught, cls('gamma', 'Gamma', 'instructor')];
    renderAt('/app/home');
    openClassSwitcher();
    expect(screen.getByText('Gamma')).toBeInTheDocument();
    expect(screen.queryByText('Instructor')).not.toBeInTheDocument();
  });
});

describe('the Help Center item', () => {
  it('opens the page in the app, not Contact in a new tab', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    renderAt('/app/home');
    fireEvent.click(screen.getByRole('button', { name: 'Help Center' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/app/help-center');
    expect(open).not.toHaveBeenCalled();
    open.mockRestore();
  });
});

describe('the Tasks - External link', () => {
  const JOB_BOARD = 'https://job191.yeterly.ai/';
  const tasksLink = () => screen.queryByRole('link', { name: /Tasks - External/ });

  it("opens the selected class's link in a new tab, last under Coursework", () => {
    state.canCreateClasses = false;
    state.role = 'student';
    state.ctx.selectedClass = { ...cls('job', 'JOB-191', 'student'), external_tasks_url: JOB_BOARD };
    renderAt('/app/home');
    press('Coursework');

    const link = tasksLink();
    expect(link).toHaveAttribute('href', JOB_BOARD);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link?.getAttribute('rel')?.split(' ')).toEqual(expect.arrayContaining(['noopener', 'noreferrer']));
    expect(link).toHaveAccessibleName(/opens in a new tab/i);
    const group = link?.closest('.sidebar-group') as HTMLElement;
    expect(within(group).getByRole('heading')).toHaveTextContent('Coursework');
    expect(within(group).getAllByRole('listitem').at(-1)).toContainElement(link);
  });

  it("shows the instructor their class's link too", () => {
    state.ctx.selectedClass = { ...taught, external_tasks_url: JOB_BOARD };
    renderAt('/app/home');
    press('Coursework');
    expect(tasksLink()).toHaveAttribute('href', JOB_BOARD);
  });

  it('is not there when the class has no link', () => {
    renderAt('/app/home');
    press('Coursework');
    expect(screen.getByText('Modules')).toBeInTheDocument();
    expect(tasksLink()).not.toBeInTheDocument();
    expect(screen.queryByText('Tasks - External')).not.toBeInTheDocument();
  });

  it('never turns a stored link that is not http(s) into a link', () => {
    state.ctx.selectedClass = { ...taught, external_tasks_url: 'javascript:alert(document.cookie)' };
    renderAt('/app/home');
    press('Coursework');
    expect(screen.queryByText('Tasks - External')).not.toBeInTheDocument();
  });

  it('lets go of focus after a click, so coming back to the tab does not hold the rail open', () => {
    // Chrome focuses a clicked link and focuses it again when you return to the tab, which the
    // rail would read as keyboard focus inside it.
    state.ctx.selectedClass = { ...taught, external_tasks_url: JOB_BOARD };
    renderAt('/app/home');
    press('Coursework');
    const link = tasksLink() as HTMLElement;
    link.addEventListener('click', (event) => event.preventDefault()); // jsdom cannot open a tab
    link.focus();
    fireEvent.click(link, { detail: 1 });
    expect(link).not.toHaveFocus();
  });

  it('keeps focus on the link after a keyboard press', () => {
    state.ctx.selectedClass = { ...taught, external_tasks_url: JOB_BOARD };
    renderAt('/app/home');
    press('Coursework');
    const link = tasksLink() as HTMLElement;
    link.addEventListener('click', (event) => event.preventDefault());
    link.focus();
    fireEvent.click(link, { detail: 0 }); // Enter on a link clicks it with detail 0
    expect(link).toHaveFocus();
  });

  it('closes the phone drawer once it opens the link', () => {
    state.ctx.selectedClass = { ...taught, external_tasks_url: JOB_BOARD };
    const onMobileClose = vi.fn();
    render(
      <MemoryRouter initialEntries={['/app/home']}>
        <Sidebar mobileOpen onMobileClose={onMobileClose} />
      </MemoryRouter>,
    );
    press('Coursework');
    // jsdom cannot open a tab; keep it from trying.
    const link = tasksLink() as HTMLElement;
    link.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(link);
    expect(onMobileClose).toHaveBeenCalledTimes(1);
  });
});

describe('the groups', () => {
  it("start with the current page's alone open, and the pages in no group in sight", () => {
    renderAt('/app/modules');
    expect(openGroups()).toEqual(['Coursework']);
    expect(screen.getByText('Modules').closest('button')).toHaveClass('active');
    expect(screen.getByText('Dashboard')).toBeInTheDocument();
    expect(screen.queryByText('Projects')).not.toBeInTheDocument();
  });

  it('start closed on Home, and with Classes open while no class is selected', () => {
    const { unmount } = renderAt('/app/home');
    expect(openGroups()).toEqual([]);
    unmount();

    state.role = null;
    state.ctx.selectedClass = null;
    renderAt('/app/home');
    expect(openGroups()).toEqual(['Classes']);
  });

  it('open and close one at a time, and stay as they are from page to page', () => {
    renderAt('/app/home');
    press('Teams', 'TAs');
    expect(openGroups()).toEqual(['Teams', 'TAs']);
    expect(screen.getByTestId('where')).toHaveTextContent('/app/home');
    fireEvent.click(screen.getByText('Roster'));
    fireEvent.click(screen.getByText('Dashboard'));
    expect(screen.getByTestId('where')).toHaveTextContent('/app/dashboard');
    expect(openGroups()).toEqual(['Teams', 'TAs']);
    press('Teams');
    expect(openGroups()).toEqual(['TAs']);
    expect(screen.queryByText('Roster')).not.toBeInTheDocument();
  });

  it('light the title of a closed one that holds the current page', () => {
    renderAt('/app/modules');
    expect(group('Coursework')).not.toHaveClass('active');
    expect(group('Coursework')).not.toHaveAttribute('aria-current');
    press('Coursework');
    expect(group('Coursework')).toHaveClass('active');
    expect(group('Coursework')).toHaveAttribute('aria-current', 'true');
    expect(screen.getByTestId('where')).toHaveTextContent('/app/modules');
  });

  it('stay closed when a link elsewhere leads into one', () => {
    render(
      <MemoryRouter initialEntries={['/app/home']}>
        <Sidebar />
        <Link to="/app/projects/p1">A search result</Link>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByText('A search result'));
    expect(openGroups()).toEqual([]);
    expect(group('Teams')).toHaveClass('active');
  });

  it('have a heading each, and name their list while it is there', () => {
    renderAt('/app/home');
    expect(screen.getByRole('heading', { name: 'Teams' })).toContainElement(group('Teams'));
    expect(group('Teams')).not.toHaveAttribute('aria-controls');
    press('Teams');
    const list = document.getElementById(group('Teams').getAttribute('aria-controls') ?? '');
    expect(within(list as HTMLElement).getByText('Roster')).toBeInTheDocument();
  });

  it('leave the phone drawer open, which goes with a page', () => {
    const onMobileClose = vi.fn();
    render(
      <MemoryRouter initialEntries={['/app/home']}>
        <Sidebar mobileOpen onMobileClose={onMobileClose} />
      </MemoryRouter>,
    );
    press('Teams', 'Teams', 'Teams');
    expect(onMobileClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Roster'));
    expect(onMobileClose).toHaveBeenCalledTimes(1);
  });
});

describe('a group that opens near the foot of a short window', () => {
  let motion: ReturnType<typeof stubMotion>;
  const scroll = vi.fn();
  beforeEach(() => {
    motion = stubMotion();
    scroll.mockReset();
    Element.prototype.scrollIntoView = scroll; // jsdom has none
  });
  afterEach(() => {
    motion.restore();
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  });
  const frame = () => act(async () => { await new Promise(requestAnimationFrame); });

  it('comes into view once it has its height, just far enough', async () => {
    renderAt('/app/home');
    press('Coursework');
    await frame();
    expect(scroll).not.toHaveBeenCalled();
    await motion.finish();
    expect(scroll.mock.calls).toEqual([[{ block: 'nearest' }]]);
    expect(scroll.mock.contexts[0]).toBe(group('Coursework').closest('.sidebar-group'));
  });

  it('is left where it is when it was open from the start, closes, or is closed again at once', async () => {
    renderAt('/app/modules');
    await frame();
    await motion.finish();
    press('Coursework');
    await frame();
    await motion.finish();
    press('Teams', 'Teams');
    await frame();
    await motion.finish();
    expect(openGroups()).toEqual([]);
    expect(scroll).not.toHaveBeenCalled();
  });
});

describe('the rail', () => {
  // Only the timers the rail sets; React's own scheduling stays real.
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
  afterEach(() => vi.useRealTimers());

  const rail = () => document.querySelector('.sidebar') as HTMLElement;
  const isExpanded = () => rail().getAttribute('data-expanded') === 'true';
  const settle = (ms: number) => act(() => vi.advanceTimersByTime(ms));
  const hoverIn = () => {
    fireEvent.pointerEnter(rail(), { pointerType: 'mouse' });
    settle(SIDEBAR_HOVER.openDelayMs);
  };
  const hoverOut = () => fireEvent.pointerLeave(rail(), { pointerType: 'mouse' });

  it('rests collapsed, with no expand button', () => {
    renderAt('/app/home');
    expect(isExpanded()).toBe(false);
    expect(screen.queryByRole('button', { name: /collapse|expand/i })).not.toBeInTheDocument();
  });

  it('expands once the pointer has rested on it, and holds while it stays', () => {
    renderAt('/app/home');
    fireEvent.pointerEnter(rail(), { pointerType: 'mouse' });
    expect(isExpanded()).toBe(false);
    settle(SIDEBAR_HOVER.openDelayMs);
    expect(isExpanded()).toBe(true);
    settle(10_000);
    expect(isExpanded()).toBe(true);
  });

  it('ignores a pointer that only passes through', () => {
    renderAt('/app/home');
    fireEvent.pointerEnter(rail(), { pointerType: 'mouse' });
    settle(SIDEBAR_HOVER.openDelayMs - 1);
    hoverOut();
    settle(10_000);
    expect(isExpanded()).toBe(false);
  });

  it('collapses a moment after the pointer leaves', () => {
    renderAt('/app/home');
    hoverIn();
    hoverOut();
    settle(SIDEBAR_HOVER.closeDelayMs - 1);
    expect(isExpanded()).toBe(true);
    settle(1);
    expect(isExpanded()).toBe(false);
  });

  it('stays open when the pointer comes back before it has closed', () => {
    renderAt('/app/home');
    hoverIn();
    hoverOut();
    settle(SIDEBAR_HOVER.closeDelayMs - 1);
    fireEvent.pointerEnter(rail(), { pointerType: 'mouse' });
    settle(10_000);
    expect(isExpanded()).toBe(true);
  });

  it('does not expand for a touch', () => {
    renderAt('/app/home');
    fireEvent.pointerEnter(rail(), { pointerType: 'touch' });
    settle(10_000);
    expect(isExpanded()).toBe(false);
  });

  it('expands for keyboard focus inside it and collapses when focus leaves', () => {
    renderAt('/app/home');
    const home = screen.getByRole('button', { name: 'Home' });
    fireEvent.focus(home);
    expect(isExpanded()).toBe(true);
    fireEvent.blur(home, { relatedTarget: null });
    expect(isExpanded()).toBe(false);
  });

  it('stays open for a group that the keyboard opens', () => {
    renderAt('/app/home');
    fireEvent.focus(group('Teams'));
    press('Teams');
    expect(openGroups()).toEqual(['Teams']);
    expect(isExpanded()).toBe(true);
  });

  it('does not hold for the focus a click leaves behind', () => {
    renderAt('/app/home');
    const messages = screen.getByRole('button', { name: 'Messages' });
    fireEvent.pointerDown(messages);
    fireEvent.focus(messages);
    fireEvent.pointerUp(messages);
    expect(isExpanded()).toBe(false);
  });

  it('lets go after a keyboard navigation', () => {
    renderAt('/app/home');
    const messages = screen.getByRole('button', { name: 'Messages' });
    fireEvent.focus(messages);
    expect(isExpanded()).toBe(true);
    fireEvent.click(messages);
    expect(screen.getByTestId('where').textContent).toBe('/app/messages');
    expect(isExpanded()).toBe(false);
  });

  it('holds while the class menu is open, and lets go once a class is picked', () => {
    renderAt('/app/home');
    hoverIn();
    openClassSwitcher();
    hoverOut();
    settle(SIDEBAR_HOVER.closeDelayMs + 1000);
    expect(isExpanded()).toBe(true);
    fireEvent.click(screen.getByText('Beta'));
    expect(isExpanded()).toBe(false);
  });

  it('is always open as the phone drawer', () => {
    const desktop = window.matchMedia;
    window.matchMedia = (query: string) => ({ ...desktop(query), matches: query.includes('max-width') });
    try {
      renderAt('/app/home');
      expect(isExpanded()).toBe(true);
    } finally {
      window.matchMedia = desktop;
    }
  });
});

describe('the class menu leaving', () => {
  let motion: ReturnType<typeof stubMotion>;
  beforeEach(() => {
    motion = stubMotion();
  });
  afterEach(() => motion.restore());

  const isExpanded = () => document.querySelector('.sidebar')?.getAttribute('data-expanded') === 'true';
  const menu = () => document.querySelector('.class-selector-menu');

  it('holds the rail open, and shows what it showed, until it has gone', async () => {
    const { rerender } = render(<MemoryRouter><Sidebar /></MemoryRouter>);
    openClassSwitcher();
    fireEvent.click(screen.getByText('Beta'));
    state.ctx.selectedClass = assisted;
    state.ctx.sidebarClasses = [assisted];
    rerender(<MemoryRouter><Sidebar /></MemoryRouter>);

    expect(menu()).toHaveAttribute('inert');
    expect(isExpanded()).toBe(true);
    const rows = Array.from(menu()!.querySelectorAll('[role="menuitemradio"]'));
    expect(rows.map((row) => row.getAttribute('aria-checked'))).toEqual(['true', 'false']);

    await motion.finish();
    expect(menu()).toBeNull();
    expect(isExpanded()).toBe(false);
  });

  it('holds the direction the phone drawer leaves in', () => {
    render(<MemoryRouter><Sidebar mobileLeaving /></MemoryRouter>);
    expect(document.querySelector('.sidebar')).toHaveClass('mobile-open', 'mobile-leaving');
  });

  it('marks its rows as switching the class, which fades the page', () => {
    renderAt('/app/home');
    openClassSwitcher();
    expect(screen.getByRole('menuitemradio', { name: /^Beta/ }).closest('[data-switches-class]')).not.toBeNull();
  });

  it('opens on the current class, and closes when Tab leaves it', () => {
    renderAt('/app/home');
    openClassSwitcher();
    expect(screen.getByRole('menuitemradio', { name: /^Alpha/ })).toHaveFocus();
    act(() => screen.getByRole('button', { name: 'Home' }).focus());
    expect(menu()).toHaveAttribute('inert');
  });

  it('a class picked with the mouse does not hold the rail when focus comes back to the tab', async () => {
    renderAt('/app/home');
    const selector = screen.getByRole('button', { name: /^Alpha/ });
    fireEvent.pointerDown(selector);
    openClassSwitcher();
    fireEvent.click(screen.getByText('Beta'));
    await motion.finish();
    expect(selector).toHaveFocus();
    fireEvent.keyDown(selector, { key: 'Control', ctrlKey: true });
    fireEvent.focus(selector);
    expect(isExpanded()).toBe(false);
  });

  it('closes on Esc, with focus from a row back on its button', async () => {
    renderAt('/app/home');
    const selector = screen.getByRole('button', { name: /^Alpha/ });
    openClassSwitcher();
    screen.getByRole('menuitemradio', { name: /^Beta/ }).focus();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(selector).toHaveFocus();
    expect(selector).toHaveAttribute('aria-expanded', 'false');
    await motion.finish();
    expect(menu()).toBeNull();
  });
});

describe('the unread count', () => {
  it('is read once, though the rail and the open row each have their own', () => {
    state.unread = 3;
    renderAt('/app/home');
    expect(screen.getByRole('button', { name: /Messages\s*3 unread$/ })).toBeInTheDocument();
    expect(document.querySelectorAll('.sidebar-item__count')).toHaveLength(2);
  });

  it('is not there with nothing unread', () => {
    renderAt('/app/home');
    expect(document.querySelector('.sidebar-item__count')).toBeNull();
  });
});
