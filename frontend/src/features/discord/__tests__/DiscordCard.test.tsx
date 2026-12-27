import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiDiscordConnection } from '@/lib/api';
import { ApiError } from '@/lib/api/client';

const discordApi = vi.hoisted(() => ({
  getDiscordConnection: vi.fn(),
  getDiscordAuthorizeUrl: vi.fn(),
  connectDiscord: vi.fn(),
  updateDiscordToggles: vi.fn(),
  disconnectDiscord: vi.fn(),
  sendDiscordTest: vi.fn(),
}));
vi.mock('@/lib/api/discord', () => ({ discordApi }));
const leaveSiteTo = vi.hoisted(() => vi.fn());
vi.mock('@/lib/leaveSite', () => ({ leaveSiteTo }));

import DiscordCard from '../DiscordCard';

const ALL_ON = { ta_meetings: true, team_meetings: true, final_review: true, deadlines: true, sprints: true };
const NOT_CONNECTED: ApiDiscordConnection = {
  project_id: 'p1',
  connected: false,
  state: null,
  sending: true,
  channel_url: null,
  connected_at: null,
  toggles: ALL_ON,
};
const CONNECTED: ApiDiscordConnection = {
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

function show(connection: ApiDiscordConnection | Error = CONNECTED) {
  if (connection instanceof Error) discordApi.getDiscordConnection.mockRejectedValue(connection);
  else discordApi.getDiscordConnection.mockResolvedValue(connection);
  const utils = render(<DiscordCard projectId="p1" />);
  return { user: userEvent.setup(), ...utils };
}

beforeEach(() => {
  vi.resetAllMocks();
});

afterEach(() => {
  window.sessionStorage.clear();
});

describe('DiscordCard — whether it shows', () => {
  it.each([404, 403])('renders nothing when the answer is a %i', async (status) => {
    const { container } = show(failure(status, 'Not Found'));
    await waitFor(() => expect(discordApi.getDiscordConnection).toHaveBeenCalledWith('p1'));
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it('renders nothing while the first answer is on its way', () => {
    discordApi.getDiscordConnection.mockReturnValue(new Promise(() => {}));
    const { container } = render(<DiscordCard projectId="p1" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('says it could not load, and loads again on Try again', async () => {
    const { user } = show(failure(500, 'Internal server error'));
    expect(await screen.findByText("Couldn't load Discord.")).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Discord' })).toBeInTheDocument();

    discordApi.getDiscordConnection.mockResolvedValue(CONNECTED);
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Connected')).toBeInTheDocument();
    expect(discordApi.getDiscordConnection).toHaveBeenCalledTimes(2);
  });
});

describe('DiscordCard — not connected', () => {
  it('says what it does and offers to connect', async () => {
    show(NOT_CONNECTED);
    const intro = await screen.findByText(/Get your team's reminders in a Discord channel\./);
    expect(intro).toHaveTextContent('needs the Manage Server permission in that Discord server.');
    expect(screen.getByRole('button', { name: 'Connect Discord' })).toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.queryByText('Connected')).not.toBeInTheDocument();
  });

  it("remembers the team, asks for Discord's address and sends the browser there", async () => {
    discordApi.getDiscordAuthorizeUrl.mockResolvedValue({ url: 'https://discord.com/oauth2/authorize?state=s' });
    const { user } = show(NOT_CONNECTED);

    await user.click(await screen.findByRole('button', { name: 'Connect Discord' }));

    await waitFor(() => expect(leaveSiteTo).toHaveBeenCalledWith('https://discord.com/oauth2/authorize?state=s'));
    expect(discordApi.getDiscordAuthorizeUrl).toHaveBeenCalledWith('p1');
    expect(window.sessionStorage.getItem('grepthink:discord:connecting')).toBe('p1');
  });

  it('is ready again when the person comes Back from Discord to the page as it was left', async () => {
    discordApi.getDiscordAuthorizeUrl.mockResolvedValue({ url: 'https://discord.com/oauth2/authorize' });
    const { user } = show(NOT_CONNECTED);

    const connect = await screen.findByRole('button', { name: 'Connect Discord' });
    await user.click(connect);
    await waitFor(() => expect(leaveSiteTo).toHaveBeenCalled());
    expect(connect).toHaveAttribute('aria-busy', 'true'); // busy while the browser leaves

    // The browser restores the page from its back-forward cache, state and all.
    act(() => {
      window.dispatchEvent(new Event('pageshow'));
    });

    expect(connect).not.toHaveAttribute('aria-busy', 'true');
    await user.click(connect);
    expect(discordApi.getDiscordAuthorizeUrl).toHaveBeenCalledTimes(2);
  });

  it('stops listening for the page being shown once it is gone', async () => {
    const remove = vi.spyOn(window, 'removeEventListener');
    const { unmount } = show(NOT_CONNECTED);
    await screen.findByRole('button', { name: 'Connect Discord' });

    unmount();

    expect(remove.mock.calls.some(([type]) => type === 'pageshow')).toBe(true);
    remove.mockRestore();
  });

  it('still connects when the browser refuses storage', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    discordApi.getDiscordAuthorizeUrl.mockResolvedValue({ url: 'https://discord.com/oauth2/authorize' });
    const { user } = show(NOT_CONNECTED);

    await user.click(await screen.findByRole('button', { name: 'Connect Discord' }));

    await waitFor(() => expect(leaveSiteTo).toHaveBeenCalled());
    setItem.mockRestore();
  });

  it('says why when the address cannot be had, and stays', async () => {
    discordApi.getDiscordAuthorizeUrl.mockRejectedValue(failure(429, 'Too many requests'));
    const { user } = show(NOT_CONNECTED);

    await user.click(await screen.findByRole('button', { name: 'Connect Discord' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Too many requests');
    expect(leaveSiteTo).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Connect Discord' })).toBeEnabled();
  });
});

describe('DiscordCard — connected', () => {
  it('shows the state, the channel link, the five toggles, the note and the test button', async () => {
    show();
    expect(await screen.findByText('Connected')).toBeInTheDocument();

    const channel = screen.getByRole('link', { name: 'Open channel' });
    expect(channel).toHaveAttribute('href', 'https://discord.com/channels/33/22');
    expect(channel).toHaveAttribute('target', '_blank');
    expect(channel).toHaveAttribute('rel', 'noreferrer');

    const switches = screen.getAllByRole('switch');
    expect(switches.map((s) => s.getAttribute('aria-labelledby')).every(Boolean)).toBe(true);
    for (const [label, when, on] of [
      ['TA meetings', '1 hour before', true],
      ['Team meetings', '1 hour before', true],
      ['Final review', 'The day before, and 1 hour before', true],
      ['Deadlines', '9 AM campus time on the last day, or the day before for one closing before 11 AM', true],
      ['Sprint start and end', '9 AM that day', false],
    ] as const) {
      const control = screen.getByRole('switch', { name: label });
      expect(control).toHaveAccessibleDescription(when);
      if (on) expect(control).toBeChecked();
      else expect(control).not.toBeChecked();
    }
    expect(switches).toHaveLength(5);
    expect(screen.getByText("Posts include the meeting's Zoom link.")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send a test message' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Disconnect' })).toBeInTheDocument();
    expect(screen.queryByText('Reminders are not being sent yet.')).not.toBeInTheDocument();
  });

  it('says so quietly while reminders are not being sent', async () => {
    show({ ...CONNECTED, sending: false });
    expect(await screen.findByText('Reminders are not being sent yet.')).toBeInTheDocument();
    expect(screen.getAllByRole('switch')).toHaveLength(5); // the choices apply once they start
  });

  it('flips a toggle at once and saves only that one', async () => {
    let answer: (value: ApiDiscordConnection) => void = () => {};
    discordApi.updateDiscordToggles.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { user } = show();

    const deadlines = await screen.findByRole('switch', { name: 'Deadlines' });
    await user.click(deadlines);

    expect(deadlines).not.toBeChecked(); // before the save answers
    expect(discordApi.updateDiscordToggles).toHaveBeenCalledWith('p1', { deadlines: false });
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
    discordApi.updateDiscordToggles.mockResolvedValue(CONNECTED);
    const { user } = show();
    await user.click(await screen.findByRole('switch', { name: label }));
    expect(discordApi.updateDiscordToggles).toHaveBeenCalledWith('p1', change);
  });

  it('puts a toggle back and says so when the save fails', async () => {
    discordApi.updateDiscordToggles.mockRejectedValue(failure(500, 'Internal server error'));
    const { user } = show();

    const deadlines = await screen.findByRole('switch', { name: 'Deadlines' });
    await user.click(deadlines);

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save that change. Try again.");
    expect(deadlines).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Sprint start and end' })).not.toBeChecked(); // the others stay
  });

  it('asks before disconnecting, and does nothing on Cancel', async () => {
    const { user } = show();

    await user.click(await screen.findByRole('button', { name: 'Disconnect' }));

    const question = screen.getByRole('alertdialog', { name: 'Disconnect Discord?' });
    expect(discordApi.disconnectDiscord).not.toHaveBeenCalled();
    await user.click(within(question).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(discordApi.disconnectDiscord).not.toHaveBeenCalled();
    expect(screen.getByText('Connected')).toBeInTheDocument();
  });

  it('disconnects on confirm and offers to connect again', async () => {
    discordApi.disconnectDiscord.mockResolvedValue(undefined);
    const { user } = show();

    await user.click(await screen.findByRole('button', { name: 'Disconnect' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Disconnect' }));

    expect(await screen.findByRole('button', { name: 'Connect Discord' })).toBeInTheDocument();
    expect(discordApi.disconnectDiscord).toHaveBeenCalledWith('p1');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });

  it('keeps the question open with the reason when disconnecting fails', async () => {
    discordApi.disconnectDiscord.mockRejectedValue(failure(503, 'Could not save your changes. Please try again.'));
    const { user } = show();

    await user.click(await screen.findByRole('button', { name: 'Disconnect' }));
    const question = screen.getByRole('alertdialog');
    await user.click(within(question).getByRole('button', { name: 'Disconnect' }));

    expect(await within(question).findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Connected')).toBeInTheDocument();
  });

  it('sends a test message and says it went', async () => {
    discordApi.sendDiscordTest.mockResolvedValue({ sent: true });
    const { user } = show();

    await user.click(await screen.findByRole('button', { name: 'Send a test message' }));

    expect(await screen.findByText('Test message sent.')).toBeInTheDocument();
    expect(discordApi.sendDiscordTest).toHaveBeenCalledWith('p1');
  });

  it("says why a test message didn't go", async () => {
    discordApi.sendDiscordTest.mockRejectedValue(failure(502, 'Discord did not accept the message. Try again in a moment.'));
    const { user } = show();

    await user.click(await screen.findByRole('button', { name: 'Send a test message' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Discord did not accept the message. Try again in a moment.');
    expect(screen.getByText('Connected')).toBeInTheDocument();
  });

  it('turns broken when the test message finds the channel gone', async () => {
    discordApi.sendDiscordTest.mockRejectedValue(failure(409, BROKEN_TEXT));
    const { user } = show();
    await screen.findByText('Connected');
    discordApi.getDiscordConnection.mockResolvedValue({ ...CONNECTED, state: 'broken' });

    await user.click(screen.getByRole('button', { name: 'Send a test message' }));

    await waitFor(() => expect(screen.queryByRole('switch')).not.toBeInTheDocument());
    expect(screen.getByText(BROKEN_TEXT)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Connect Discord' })).toBeInTheDocument();
  });
});

describe('DiscordCard — broken', () => {
  it('says Discord stopped accepting posts and offers to connect again', async () => {
    discordApi.getDiscordAuthorizeUrl.mockResolvedValue({ url: 'https://discord.com/oauth2/authorize' });
    const { user } = show({ ...CONNECTED, state: 'broken' });

    expect(await screen.findByRole('alert')).toHaveTextContent(BROKEN_TEXT);
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send a test message' })).not.toBeInTheDocument();
    expect(screen.queryByText('Connected')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Connect Discord' }));
    await waitFor(() => expect(leaveSiteTo).toHaveBeenCalledWith('https://discord.com/oauth2/authorize'));
  });
});

describe('DiscordCard — another team', () => {
  it('reads the new team and drops the old answer', async () => {
    const { rerender } = show();
    await screen.findByText('Connected');
    discordApi.getDiscordConnection.mockResolvedValue({ ...NOT_CONNECTED, project_id: 'p2' });

    rerender(<DiscordCard projectId="p2" />);

    expect(await screen.findByRole('button', { name: 'Connect Discord' })).toBeInTheDocument();
    expect(discordApi.getDiscordConnection).toHaveBeenLastCalledWith('p2');
  });
});
