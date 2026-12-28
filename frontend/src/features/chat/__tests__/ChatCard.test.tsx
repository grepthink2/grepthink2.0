import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubMotion } from '@/test/motion';
import type { ApiChatConnection } from '@/lib/api';
import { ApiError } from '@/lib/api/client';

const chatApi = vi.hoisted(() => ({
  getChatConnections: vi.fn(),
  getChatAuthorizeUrl: vi.fn(),
  updateChatToggles: vi.fn(),
  disconnectChat: vi.fn(),
  sendChatTest: vi.fn(),
}));
vi.mock('@/lib/api/chat', () => ({ chatApi }));
const leaveSiteTo = vi.hoisted(() => vi.fn());
vi.mock('@/lib/leaveSite', () => ({ leaveSiteTo }));

import ChatCard from '../ChatCard';

const ALL_ON = { ta_meetings: true, team_meetings: true, final_review: true, deadlines: true, sprints: true };
const NOT_CONNECTED: ApiChatConnection = {
  provider: 'discord',
  project_id: 'p1',
  connected: false,
  state: null,
  sending: true,
  channel_url: null,
  connected_at: null,
  toggles: ALL_ON,
};
const CONNECTED: ApiChatConnection = {
  provider: 'discord',
  project_id: 'p1',
  connected: true,
  state: 'active',
  sending: true,
  channel_url: 'https://discord.com/channels/33/22',
  connected_at: '2026-10-01T17:00:00+00:00',
  toggles: { ...ALL_ON, sprints: false },
};
const BROKEN_TEXT = 'Discord stopped accepting posts for this channel. Connect again.';

const failure = (status: number, detail?: unknown) => new ApiError(status, detail, `Request failed with status ${status}`);

const SLACK_OFF: ApiChatConnection = { ...NOT_CONNECTED, provider: 'slack' };
const SLACK_ON: ApiChatConnection = {
  ...CONNECTED,
  provider: 'slack',
  channel_url: 'https://app.slack.com/client/T1/C1',
  toggles: ALL_ON,
};

const answers = (...connections: ApiChatConnection[]) => chatApi.getChatConnections.mockResolvedValue({ connections });

function show(...connections: ApiChatConnection[]) {
  answers(...connections);
  const utils = render(<ChatCard projectId="p1" />);
  return { user: userEvent.setup(), ...utils };
}

/** The card, with its dialog open. */
async function manage(...connections: ApiChatConnection[]) {
  const utils = show(...connections);
  await utils.user.click(await screen.findByRole('button', { name: 'Manage' }));
  return { ...utils, dialog: screen.getByRole('dialog') };
}

/** One service's line on the card (it stays in the page under the dialog). */
const line = (name: string) =>
  screen.getAllByRole('listitem', { hidden: true }).find((item) => item.textContent?.startsWith(name)) as HTMLElement;

beforeEach(() => {
  vi.resetAllMocks();
});

afterEach(() => {
  window.sessionStorage.clear();
});

describe('ChatCard — whether it shows', () => {
  it.each([404, 403])('renders nothing when the answer is a %i', async (status) => {
    chatApi.getChatConnections.mockRejectedValue(failure(status, 'Not Found'));
    const { container } = render(<ChatCard projectId="p1" />);
    await waitFor(() => expect(chatApi.getChatConnections).toHaveBeenCalledWith('p1'));
    await act(async () => {});
    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing when no service is set up', async () => {
    const { container } = show();
    await waitFor(() => expect(chatApi.getChatConnections).toHaveBeenCalled());
    await act(async () => {});
    expect(container).toBeEmptyDOMElement();
  });

  it('holds its place until the first answer, then puts the card in it', async () => {
    let answer: (value: unknown) => void = () => {};
    chatApi.getChatConnections.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    render(<ChatCard projectId="p1" placeholder={<div data-testid="place" />} />);
    expect(screen.getByTestId('place')).toBeInTheDocument();

    await act(async () => answer({ connections: [CONNECTED] }));
    expect(screen.getByRole('heading', { name: 'Chat reminders' })).toBeInTheDocument();
    expect(screen.queryByTestId('place')).not.toBeInTheDocument();
  });

  it('folds that place shut, once, when there turns out to be no card', async () => {
    const motion = stubMotion();
    try {
      answers();
      const { container } = render(<ChatCard projectId="p1" placeholder={<div data-testid="place" />} />);
      await waitFor(() => expect(screen.getByTestId('place').closest('[inert]')).not.toBeNull());
      await motion.finish();
      expect(container).toBeEmptyDOMElement();
    } finally {
      motion.restore();
    }
  });

  it('says it could not load, and loads again on Try again', async () => {
    chatApi.getChatConnections.mockRejectedValue(failure(500, 'Internal server error'));
    render(<ChatCard projectId="p1" />);
    expect(await screen.findByText("Couldn't load chat reminders.")).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Chat reminders' })).toBeInTheDocument();

    answers(CONNECTED);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('4 of 5 reminders are on.')).toBeInTheDocument();
    expect(chatApi.getChatConnections).toHaveBeenCalledTimes(2);
  });
});

describe('ChatCard — a line per service', () => {
  it.each([
    ['not connected', NOT_CONNECTED, 'Not connected'],
    ['connected', CONNECTED, '4 of 5 reminders are on.'],
    ['broken', { ...CONNECTED, state: 'broken' as const }, 'Needs reconnecting'],
  ])('one service, %s', async (_state, connection, words) => {
    show(connection);
    expect(await screen.findByText(words)).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(line('Discord')).toHaveTextContent(words);
    // Everything else is behind Manage.
    expect(screen.getAllByRole('button')).toEqual([screen.getByRole('button', { name: 'Manage' })]);
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText('Reminders are not being sent yet.')).not.toBeInTheDocument();
  });

  it('two services, each with its own state', async () => {
    show({ ...CONNECTED, state: 'broken' }, SLACK_ON);
    await screen.findByText('Needs reconnecting');
    expect(line('Discord')).toHaveTextContent('Needs reconnecting');
    expect(line('Slack')).toHaveTextContent('All reminders are on.');
  });

  it('says quietly, on that line, that a connected service is not being sent reminders', async () => {
    show({ ...CONNECTED, sending: false }, { ...SLACK_OFF, sending: false });
    await screen.findByText('4 of 5 reminders are on.');
    expect(line('Discord')).toHaveTextContent('Reminders are not being sent yet.');
    expect(line('Slack')).toHaveTextContent(/^SlackNot connected$/);
  });
});

describe('ChatSettingsModal — its shape', () => {
  it('has no tabs with one service, and is named for it', async () => {
    const { dialog } = await manage(CONNECTED);
    expect(dialog).toHaveAccessibleName('Discord reminders');
    expect(within(dialog).queryByRole('tablist')).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('tabpanel')).not.toBeInTheDocument();
    expect(within(dialog).getAllByRole('switch')).toHaveLength(5);
  });

  it('has a tab per service, each with its mark, and opens on the connected one', async () => {
    const { dialog } = await manage(NOT_CONNECTED, SLACK_ON);
    expect(dialog).toHaveAccessibleName('Chat reminders');
    const tabs = within(dialog).getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Discord', 'Slack']);
    for (const tab of tabs) expect(tab.querySelector('svg')).not.toBeNull();
    expect(within(dialog).getByRole('tab', { name: 'Slack' })).toHaveAttribute('aria-selected', 'true');
    expect(within(dialog).getByRole('tabpanel', { name: 'Slack' })).toBeInTheDocument();
    expect(within(dialog).getAllByRole('switch')).toHaveLength(5);
  });

  it('opens on the first when none is connected, and the arrow keys move', async () => {
    const { user, dialog } = await manage(NOT_CONNECTED, SLACK_OFF);
    const discord = within(dialog).getByRole('tab', { name: 'Discord' });
    expect(discord).toHaveAttribute('aria-selected', 'true');
    expect(within(dialog).getByRole('button', { name: 'Connect Discord' })).toBeInTheDocument();

    act(() => discord.focus());
    await user.keyboard('{ArrowRight}');

    expect(within(dialog).getByRole('tab', { name: 'Slack' })).toHaveFocus();
    expect(within(dialog).getByRole('button', { name: 'Connect Slack' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Connect Discord' })).not.toBeInTheDocument();
  });

  it('closes on Done', async () => {
    const { user, dialog } = await manage(CONNECTED);
    await user.click(within(dialog).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByText('4 of 5 reminders are on.')).toBeInTheDocument();
  });
});

describe('ProviderPanel — not connected', () => {
  it('says what it does and offers to connect', async () => {
    const { dialog } = await manage(NOT_CONNECTED);
    const intro = within(dialog).getByText(/Get your team's reminders in a Discord channel\./);
    expect(intro).toHaveTextContent('needs the Manage Server permission in that Discord server.');
    expect(within(dialog).getByRole('button', { name: 'Connect Discord' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('switch')).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Disconnect' })).not.toBeInTheDocument();
  });

  it.each([
    ['Discord', 'discord'],
    ['Slack', 'slack'],
  ])("remembers the team, asks for %s's address and sends the browser there", async (label, provider) => {
    chatApi.getChatAuthorizeUrl.mockResolvedValue({ url: 'https://service.example/install?state=s' });
    const { user } = await manage(provider === 'slack' ? SLACK_OFF : NOT_CONNECTED);

    await user.click(screen.getByRole('button', { name: `Connect ${label}` }));

    await waitFor(() => expect(leaveSiteTo).toHaveBeenCalledWith('https://service.example/install?state=s'));
    expect(chatApi.getChatAuthorizeUrl).toHaveBeenCalledWith('p1', provider);
    expect(window.sessionStorage.getItem(`grepthink:chat:connecting:${provider}`)).toBe('p1');
  });

  it('is ready again when the person comes Back from the service to the page as it was left', async () => {
    chatApi.getChatAuthorizeUrl.mockResolvedValue({ url: 'https://discord.com/oauth2/authorize' });
    const { user } = await manage(NOT_CONNECTED);

    const connect = screen.getByRole('button', { name: 'Connect Discord' });
    await user.click(connect);
    await waitFor(() => expect(leaveSiteTo).toHaveBeenCalled());
    expect(connect).toHaveAttribute('aria-busy', 'true'); // busy while the browser leaves

    // The browser restores the page from its back-forward cache, state and all.
    act(() => {
      window.dispatchEvent(new Event('pageshow'));
    });

    expect(connect).not.toHaveAttribute('aria-busy', 'true');
    await user.click(connect);
    expect(chatApi.getChatAuthorizeUrl).toHaveBeenCalledTimes(2);
  });

  it('stops listening for the page being shown once it is gone', async () => {
    const remove = vi.spyOn(window, 'removeEventListener');
    const { unmount } = await manage(NOT_CONNECTED);

    unmount();

    expect(remove.mock.calls.some(([type]) => type === 'pageshow')).toBe(true);
    remove.mockRestore();
  });

  it('still connects when the browser refuses storage', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    chatApi.getChatAuthorizeUrl.mockResolvedValue({ url: 'https://discord.com/oauth2/authorize' });
    const { user } = await manage(NOT_CONNECTED);

    await user.click(screen.getByRole('button', { name: 'Connect Discord' }));

    await waitFor(() => expect(leaveSiteTo).toHaveBeenCalled());
    setItem.mockRestore();
  });

  it('says why when the address cannot be had, and stays', async () => {
    chatApi.getChatAuthorizeUrl.mockRejectedValue(failure(429, 'Too many requests'));
    const { user } = await manage(NOT_CONNECTED);

    await user.click(screen.getByRole('button', { name: 'Connect Discord' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Too many requests');
    expect(leaveSiteTo).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Connect Discord' })).toBeEnabled();
  });
});

describe('ProviderPanel — connected', () => {
  it('holds the five toggles, the note, the test button, the channel link and Disconnect', async () => {
    const { dialog } = await manage(CONNECTED);
    const inside = within(dialog);

    const channel = inside.getByRole('link', { name: 'Open channel' });
    expect(channel).toHaveAttribute('href', 'https://discord.com/channels/33/22');
    expect(channel).toHaveAttribute('target', '_blank');
    expect(channel).toHaveAttribute('rel', 'noreferrer');

    for (const [label, when, on] of [
      ['TA meetings', '1 hour before', true],
      ['Team meetings', '1 hour before', true],
      ['Final review', 'The day before, and 1 hour before', true],
      ['Deadlines', '9 AM campus time on the last day, or the day before for one closing before 11 AM', true],
      ['Sprint start and end', '9 AM that day', false],
    ] as const) {
      const control = inside.getByRole('switch', { name: label });
      expect(control).toHaveAccessibleDescription(when);
      if (on) expect(control).toBeChecked();
      else expect(control).not.toBeChecked();
    }
    expect(inside.getAllByRole('switch')).toHaveLength(5);
    expect(inside.getByText("Posts include the meeting's Zoom link.")).toBeInTheDocument();
    expect(inside.getByRole('button', { name: 'Send a test message' })).toBeInTheDocument();
    expect(inside.getByRole('button', { name: 'Disconnect' })).toBeInTheDocument();
    expect(inside.queryByText('Reminders are not being sent yet.')).not.toBeInTheDocument();
  });

  it('says there too that reminders are not being sent, with the choices still open', async () => {
    const { dialog } = await manage({ ...CONNECTED, sending: false });
    expect(within(dialog).getByText('Reminders are not being sent yet.')).toBeInTheDocument();
    expect(within(dialog).getAllByRole('switch')).toHaveLength(5); // the choices apply once they start
  });

  it('flips a toggle at once, saves only that one, and the card counts it', async () => {
    let answer: (value: ApiChatConnection) => void = () => {};
    chatApi.updateChatToggles.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { user } = await manage(CONNECTED, SLACK_ON);

    const deadlines = screen.getByRole('switch', { name: 'Deadlines' });
    await user.click(deadlines);

    expect(deadlines).not.toBeChecked(); // before the save answers
    expect(chatApi.updateChatToggles).toHaveBeenCalledWith('p1', 'discord', { deadlines: false });
    expect(line('Discord')).toHaveTextContent('3 of 5 reminders are on.');
    expect(line('Slack')).toHaveTextContent('All reminders are on.'); // the other service keeps its own
    answer({ ...CONNECTED, toggles: { ...CONNECTED.toggles, deadlines: false } });
    await waitFor(() => expect(deadlines).not.toBeChecked());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each([
    ['TA meetings', { ta_meetings: false }],
    ['Team meetings', { team_meetings: false }],
    ['Final review', { final_review: false }],
    ['Sprint start and end', { sprints: true }], // off in this answer
  ])('saves the "%s" toggle as its own kind', async (label, change) => {
    chatApi.updateChatToggles.mockResolvedValue(CONNECTED);
    const { user } = await manage(CONNECTED);
    await user.click(screen.getByRole('switch', { name: label }));
    expect(chatApi.updateChatToggles).toHaveBeenCalledWith('p1', 'discord', change);
  });

  it('puts a toggle back and says so when the save fails', async () => {
    chatApi.updateChatToggles.mockRejectedValue(failure(500, 'Internal server error'));
    const { user } = await manage(CONNECTED);

    const deadlines = screen.getByRole('switch', { name: 'Deadlines' });
    await user.click(deadlines);

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save that change. Try again.");
    expect(deadlines).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Sprint start and end' })).not.toBeChecked(); // the others stay
  });

  it('sends a test message and says it went', async () => {
    chatApi.sendChatTest.mockResolvedValue({ sent: true });
    const { user } = await manage(CONNECTED);

    await user.click(screen.getByRole('button', { name: 'Send a test message' }));

    expect(await screen.findByText('Test message sent.')).toBeInTheDocument();
    expect(chatApi.sendChatTest).toHaveBeenCalledWith('p1', 'discord');
  });

  it("says why a test message didn't go", async () => {
    chatApi.sendChatTest.mockRejectedValue(failure(502, 'Discord did not accept the message. Try again in a moment.'));
    const { user } = await manage(CONNECTED);

    await user.click(screen.getByRole('button', { name: 'Send a test message' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Discord did not accept the message. Try again in a moment.');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('stays open on that tab, now broken, when the test message finds the channel gone', async () => {
    chatApi.sendChatTest.mockRejectedValue(failure(409, 'Slack stopped accepting posts for this channel. Connect again.'));
    const { user, dialog } = await manage(CONNECTED, SLACK_ON);
    await user.click(within(dialog).getByRole('tab', { name: 'Slack' }));
    answers(CONNECTED, { ...SLACK_ON, state: 'broken' });

    await user.click(within(dialog).getByRole('button', { name: 'Send a test message' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Slack stopped accepting posts for this channel. Connect again.',
    );
    expect(within(dialog).getByRole('tab', { name: 'Slack' })).toHaveAttribute('aria-selected', 'true');
    expect(within(dialog).getByRole('button', { name: 'Connect Slack' })).toBeInTheDocument();
    expect(line('Slack')).toHaveTextContent('Needs reconnecting');
    expect(within(dialog).getByRole('tabpanel', { name: 'Slack' })).toContainElement(document.activeElement as HTMLElement);
  });

  it('keeps the dialog and what it shows when the connections cannot be read again', async () => {
    chatApi.sendChatTest.mockRejectedValue(failure(409, BROKEN_TEXT));
    const { user, dialog } = await manage(CONNECTED);
    chatApi.getChatConnections.mockRejectedValue(failure(500, 'Internal server error'));

    await user.click(within(dialog).getByRole('button', { name: 'Send a test message' }));

    expect(await screen.findByText("Couldn't refresh chat reminders. Try again.")).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBe(dialog); // the same one, never closed and opened again
    expect(within(dialog).getAllByRole('switch')).toHaveLength(5);
    expect(screen.queryByText("Couldn't load chat reminders.")).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(line('Discord')).toHaveTextContent('4 of 5 reminders are on.');
  });
});

describe('ProviderPanel — broken', () => {
  it('says the service stopped accepting posts and offers to connect again, or to disconnect', async () => {
    chatApi.getChatAuthorizeUrl.mockResolvedValue({ url: 'https://discord.com/oauth2/authorize' });
    const { user, dialog } = await manage({ ...CONNECTED, state: 'broken' });

    expect(within(dialog).getByRole('alert')).toHaveTextContent(BROKEN_TEXT);
    expect(within(dialog).queryByRole('switch')).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Send a test message' })).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Disconnect' })).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Connect Discord' }));
    await waitFor(() => expect(leaveSiteTo).toHaveBeenCalledWith('https://discord.com/oauth2/authorize'));
  });

  it('says why when connecting again cannot start', async () => {
    chatApi.getChatAuthorizeUrl.mockRejectedValue(new TypeError('Failed to fetch'));
    const { user, dialog } = await manage({ ...CONNECTED, state: 'broken' });

    await user.click(within(dialog).getByRole('button', { name: 'Connect Discord' }));

    expect(await within(dialog).findByText("Couldn't start connecting. Try again.")).toBeInTheDocument();
  });
});

describe.each([
  ['active', CONNECTED],
  ['broken', { ...CONNECTED, state: 'broken' as const }],
])('ProviderPanel — disconnecting while %s', (_state, connection) => {
  const QUESTION = { name: /^Disconnect Discord\?/ };

  async function ask() {
    const utils = await manage(connection);
    await utils.user.click(within(utils.dialog).getByRole('button', { name: 'Disconnect' }));
    return { ...utils, question: within(utils.dialog).getByRole('group', QUESTION) };
  }

  it.each(['Cancel', 'Esc'])('asks in a row, with no second dialog, and does nothing on %s', async (way) => {
    const { user, dialog, question } = await ask();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();

    if (way === 'Esc') await user.keyboard('{Escape}');
    else await user.click(within(question).getByRole('button', { name: 'Cancel' }));

    expect(within(dialog).queryByRole('group', QUESTION)).not.toBeInTheDocument();
    expect(chatApi.disconnectChat).not.toHaveBeenCalled();
    expect(within(dialog).getByRole('button', { name: 'Disconnect' })).toHaveFocus();
  });

  it('forgets the question when the dialog is closed and opened again', async () => {
    const { user, dialog } = await ask();
    await user.click(within(dialog).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Manage' }));

    expect(screen.queryByRole('group', QUESTION)).not.toBeInTheDocument();
  });

  it('holds the dialog open while it runs, then offers to connect in the same place', async () => {
    let done: () => void = () => {};
    chatApi.disconnectChat.mockReturnValue(new Promise<void>((resolve) => (done = resolve)));
    const { user, dialog, question } = await ask();

    await user.click(within(question).getByRole('button', { name: 'Disconnect' }));

    expect(chatApi.disconnectChat).toHaveBeenCalledWith('p1', 'discord');
    expect(within(dialog).getByRole('button', { name: 'Done' })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Close' })).toBeDisabled();

    await act(async () => done());

    expect(within(dialog).getByRole('button', { name: 'Connect Discord' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Done' })).toBeEnabled();
    expect(within(dialog).queryByRole('button', { name: 'Disconnect' })).not.toBeInTheDocument();
    expect(dialog).toContainElement(document.activeElement as HTMLElement); // focus is not lost with the question
    expect(line('Discord')).toHaveTextContent('Not connected');
  });

  it('keeps the question open with the reason when it fails', async () => {
    chatApi.disconnectChat.mockRejectedValue(failure(503, 'Could not save your changes. Please try again.'));
    const { user, dialog, question } = await ask();

    await user.click(within(question).getByRole('button', { name: 'Disconnect' }));

    expect(await within(dialog).findByText('Could not save your changes. Please try again.')).toBeInTheDocument();
    expect(within(dialog).getByRole('group', QUESTION)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Done' })).toBeEnabled();
  });

  it('folds the question into the button’s place, and Cancel gives the focus back at once', async () => {
    const motion = stubMotion();
    try {
      const { user, dialog } = await manage(connection);
      await user.click(within(dialog).getByRole('button', { name: 'Disconnect' }));
      const question = within(dialog).getByRole('group', QUESTION);
      expect(within(question).getByRole('button', { name: 'Cancel' })).toHaveFocus();
      await user.keyboard('{Escape}');
      expect(question.closest('[inert]')).not.toBeNull();
      const button = within(dialog).getAllByRole('button', { name: 'Disconnect' }).find((b) => !question.contains(b));
      expect(button).toHaveFocus();
      await motion.finish();
      expect(question).not.toBeInTheDocument();
    } finally {
      motion.restore();
    }
  });
});

describe('ChatCard — another team', () => {
  it("keeps the new team's answer when the old team's comes after it", async () => {
    let late: (value: { connections: ApiChatConnection[] }) => void = () => {};
    chatApi.getChatConnections.mockReturnValueOnce(new Promise((resolve) => (late = resolve)));
    const { rerender } = render(<ChatCard projectId="p1" />);
    answers({ ...NOT_CONNECTED, project_id: 'p2' });

    rerender(<ChatCard projectId="p2" />);
    expect(await screen.findByText('Not connected')).toBeInTheDocument();

    await act(async () => late({ connections: [CONNECTED] }));
    expect(screen.getByText('Not connected')).toBeInTheDocument();
    expect(screen.queryByText('4 of 5 reminders are on.')).not.toBeInTheDocument();
  });

  it("reads the new team, closes the dialog, and leaves it alone when the old team's save fails late", async () => {
    let fail: (reason: unknown) => void = () => {};
    chatApi.updateChatToggles.mockReturnValue(new Promise((_resolve, reject) => (fail = reject)));
    const { user, rerender } = await manage(CONNECTED);
    await user.click(screen.getByRole('switch', { name: 'Deadlines' }));
    answers({ ...CONNECTED, project_id: 'p2', toggles: { ...ALL_ON, deadlines: false } });

    rerender(<ChatCard projectId="p2" />);

    expect(await screen.findByText('4 of 5 reminders are on.')).toBeInTheDocument();
    expect(chatApi.getChatConnections).toHaveBeenLastCalledWith('p2');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // The first team's save fails late: putting its toggle back touches nothing of this team's.
    await act(async () => fail(failure(500)));
    expect(screen.getByText('4 of 5 reminders are on.')).toBeInTheDocument();
  });
});
