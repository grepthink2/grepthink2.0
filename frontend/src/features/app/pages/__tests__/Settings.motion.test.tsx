/** How Settings arrives and leaves, and what folds inside it. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cssRules } from '@/test/cssRules';
import { stubMotion } from '@/test/motion';

const session = vi.hoisted(() => ({
  user: { id: 'u1', email: 'ann@gmail.com', user_metadata: {} },
  canCreateClasses: false,
}));
const feed = vi.hoisted(() => ({ getCalendarFeed: vi.fn(), createCalendarFeed: vi.fn(), deleteCalendarFeed: vi.fn() }));
vi.mock('@/lib/auth', () => ({ useAuth: () => session }));
vi.mock('@/lib/classContext', () => ({ useClass: () => ({ classes: [] }) }));
vi.mock('@/lib/institutions', () => ({ useInstitutions: () => [] }));
vi.mock('@/lib/supabaseClient', () => ({ supabase: { storage: { from: vi.fn() } } }));
vi.mock('@/lib/api/calendarFeed', () => ({ calendarFeedApi: feed }));
vi.mock('@/lib/api', async () => ({
  ApiError: (await vi.importActual<typeof import('@/lib/api')>('@/lib/api')).ApiError,
  apiRequest: vi.fn(),
  api: {
    checkEmail: vi.fn(),
    verifyEduEmail: vi.fn(),
    getMcpConnections: vi.fn(),
    disconnectMcpConnection: vi.fn(),
  },
}));

import { api, apiRequest } from '@/lib/api';
import Settings from '../Settings';

const PROFILE = { id: 'u1', first_name: 'Ann', last_name: 'Lee', edu_email: null, image_url: 'https://example.test/ann.png' };
const URL_PATH = '/api/calendar/u1.sig.ics';

let motion: ReturnType<typeof stubMotion>;
const revoke = vi.fn();
beforeEach(() => {
  vi.resetAllMocks();
  motion = stubMotion();
  vi.mocked(apiRequest).mockResolvedValue(PROFILE);
  vi.mocked(api.checkEmail).mockResolvedValue({ available: true });
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:new', revokeObjectURL: revoke }));
});
afterEach(() => {
  motion.restore();
  vi.unstubAllGlobals();
});

const sheet = () => screen.getByRole('dialog', { name: 'Settings', hidden: true });
const firstName = () => screen.getByLabelText('First Name');
const loaded = () => waitFor(() => expect(firstName()).toHaveValue('Ann'));

describe('Settings — arriving and leaving', () => {
  it('leaves with its edits and its picked photo on show, asks nothing, and gives focus back', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const page = (isOpen: boolean) => (
      <><button type="button">Opener</button><Settings isOpen={isOpen} onClose={onClose} /></>
    );
    const { rerender } = render(page(false));
    screen.getByRole('button', { name: 'Opener' }).focus();
    rerender(page(true));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Profile' })).toHaveFocus());
    await loaded();
    await user.type(firstName(), 'a');
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [new File(['x'], 'me.png')] } });
    expect(screen.getByAltText('Profile avatar')).toHaveAttribute('src', 'blob:new');

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    rerender(page(false));
    expect(sheet()).toHaveAttribute('inert');
    expect(screen.getByAltText('Profile avatar')).toHaveAttribute('src', 'blob:new');
    expect(firstName()).toHaveValue('Anna');
    expect(revoke).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Opener' })).toHaveFocus();

    await motion.finish();
    expect(screen.queryByRole('dialog', { hidden: true })).not.toBeInTheDocument();
    expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:new');
  });

  it('reads the profile afresh each time it opens, also while the last is still leaving', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Settings isOpen onClose={() => {}} />);
    await loaded();
    await user.type(firstName(), ' edited');
    rerender(<Settings isOpen={false} onClose={() => {}} />);
    rerender(<Settings isOpen onClose={() => {}} />);
    await loaded();
    expect(apiRequest).toHaveBeenCalledTimes(2);
    expect(sheet()).not.toHaveAttribute('inert');
  });

  it('starts empty, with Save off, when the profile fails to load the second time', async () => {
    const { rerender } = render(<Settings isOpen onClose={() => {}} />);
    await loaded();
    rerender(<Settings isOpen={false} onClose={() => {}} />);
    await motion.finish();
    vi.mocked(apiRequest).mockRejectedValue(new Error('offline'));
    rerender(<Settings isOpen onClose={() => {}} />);
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your profile");
    expect(firstName()).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Save Changes' })).toBeDisabled();
  });

  it('folds the failed load away once Try again works', async () => {
    vi.mocked(apiRequest).mockRejectedValueOnce(new Error('offline'));
    const user = userEvent.setup();
    render(<Settings isOpen onClose={() => {}} />);
    const alert = await screen.findByRole('alert');
    expect(alert.closest('.gt-fold')).toHaveAttribute('data-folding');
    await motion.finish();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(alert.closest('.gt-fold')).toHaveClass('gt-fold--shut');
    await loaded();
    await motion.finish();
    expect(alert).not.toBeInTheDocument();
  });

  it('writes no keyframes of its own', () => {
    const rules = cssRules('.settings-modal__feedback');
    expect(rules).not.toHaveLength(0);
    expect(rules.every((rule) => !rule.getPropertyValue('animation'))).toBe(true);
  });
});

describe('Settings — a finished save', () => {
  it('says so on the button, with a drawn check, until the next edit, a new photo too', async () => {
    const user = userEvent.setup();
    render(<Settings isOpen onClose={() => {}} />);
    await loaded();
    await user.click(screen.getByRole('button', { name: 'Save Changes' }));
    const saved = await screen.findByRole('button', { name: 'Changes saved' });
    expect(saved.querySelector('.gt-swap__layer--in .gt-drawn-check--draws')).toBeInTheDocument();
    expect(screen.getByText('Changes saved.')).toHaveAttribute('role', 'status');

    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [new File(['x'], 'me.png')] } });
    expect(screen.getByRole('button', { name: 'Save Changes' })).toBe(saved);
  });
});

describe('Settings — the school email dialog', () => {
  it('still names the address as it leaves, and counts a verified one closed early', async () => {
    vi.mocked(api.verifyEduEmail).mockResolvedValue({} as never);
    const user = userEvent.setup();
    render(<Settings isOpen onClose={() => {}} />);
    await loaded();
    await user.type(screen.getByLabelText(/roster email/), 'ann@ucsc.edu');
    await user.click(screen.getByRole('button', { name: 'Save Changes' }));
    const dialog = await screen.findByRole('dialog', { name: 'Verify school email' });
    const [first] = within(dialog).getAllByRole('textbox');
    await waitFor(() => expect(first).toHaveFocus());
    fireEvent.paste(first, { clipboardData: { getData: () => '123456' } });
    const verified = await within(dialog).findByText('Email verified!');
    expect(verified.querySelector('.gt-drawn-check--draws')).toBeInTheDocument();

    // The arrow back counts it as the × does.
    await user.click(within(dialog).getByRole('button', { name: 'Back to Settings' }));
    expect(dialog).toHaveAttribute('inert');
    expect(dialog).toHaveTextContent('ann@ucsc.edu');
    expect(screen.queryByText(/was not verified/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Changes saved' })).toBeInTheDocument();
    await motion.finish();
    expect(dialog).not.toBeInTheDocument();
    expect(sheet()).toBeInTheDocument();
  });

  it('is the only one Esc closes', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<Settings isOpen onClose={onClose} />);
    await loaded();
    await user.click(screen.getByRole('button', { name: 'Change' }));
    const dialog = screen.getByRole('dialog', { name: 'Change email address' });
    await waitFor(() => expect(screen.getByLabelText('New email address')).toHaveFocus());
    await user.keyboard('{Escape}');
    expect(dialog).toHaveAttribute('inert');
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('Settings — its sections', () => {
  it('folds a disconnected app away, then says that none is left', async () => {
    vi.mocked(api.getMcpConnections).mockResolvedValue({
      connections: [{ client_id: 'c1', app_name: 'Claude', connected_at: '2026-10-20T17:00:00Z', last_used_at: null }],
    });
    vi.mocked(api.disconnectMcpConnection).mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<Settings isOpen onClose={() => {}} initialSection="apps" />);
    const row = (await screen.findByText('Claude')).closest('li')!;
    expect(row).not.toHaveAttribute('data-folding'); // there from the start
    await user.click(screen.getByRole('button', { name: 'Disconnect Claude' }));
    await waitFor(() => expect(row).toHaveClass('gt-fold--shut'));
    expect(row).toHaveTextContent('Claude');
    expect(screen.queryByText('No apps are connected.')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Connected apps' })).toHaveFocus();
    await motion.finish();
    expect(row).not.toBeInTheDocument();
    expect(screen.getByText('No apps are connected.')).toBeInTheDocument();
  });

  it('confirms a copy on its button, and folds the question and the link', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    feed.getCalendarFeed.mockResolvedValue({ enabled: true, path: URL_PATH, last_fetched_at: null });
    feed.deleteCalendarFeed.mockResolvedValue(undefined);
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    render(<Settings isOpen onClose={() => {}} initialSection="calendar" />);
    const copy = await screen.findByRole('button', { name: 'Copy' });
    await user.click(copy);
    await waitFor(() => expect(copy).toHaveAccessibleName('Copied'));
    expect(screen.getByText('Link copied.')).toHaveAttribute('role', 'status');

    await user.click(screen.getByRole('button', { name: 'Turn off' }));
    const question = screen.getByRole('group');
    expect(within(question).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await motion.finish();
    await user.click(within(question).getByRole('button', { name: 'Turn off' }));
    expect(await screen.findByRole('button', { name: 'Create calendar link' })).toBeInTheDocument();
    const link = screen.getByDisplayValue(new RegExp(URL_PATH)); // holds its address as it folds
    expect(question).toHaveTextContent('Turn off your calendar link?');
    await motion.finish();
    expect(link).not.toBeInTheDocument();
  });
});
