import { StrictMode } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api/client';

const chatApi = vi.hoisted(() => ({ connectChat: vi.fn() }));
vi.mock('@/lib/api/chat', () => ({ chatApi }));

import ChatCallback from '../ChatCallback';

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname + location.search}</p>;
}

function open(search: string, { strict = false, service = 'discord' } = {}) {
  const tree = (
    <MemoryRouter initialEntries={[`/app/${service}/callback${search}`]}>
      <Routes>
        <Route path="/app/discord/callback" element={<><ChatCallback provider="discord" /><Where /></>} />
        <Route path="/app/slack/callback" element={<><ChatCallback provider="slack" /><Where /></>} />
        <Route path="/app/projects/:projectId" element={<Where />} />
        <Route path="/app/home" element={<Where />} />
      </Routes>
    </MemoryRouter>
  );
  return render(strict ? <StrictMode>{tree}</StrictMode> : tree);
}

const CONNECTION = { provider: 'discord', project_id: 'p1', connected: true };

beforeEach(() => {
  vi.resetAllMocks();
});

afterEach(() => {
  window.sessionStorage.clear();
});

describe('ChatCallback', () => {
  it('finishes the install and goes to the team the answer names', async () => {
    chatApi.connectChat.mockResolvedValue(CONNECTION);
    window.sessionStorage.setItem('grepthink:chat:connecting:discord', 'p-other');

    open('?code=the-code&state=the.state');

    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/app/projects/p1'));
    expect(chatApi.connectChat).toHaveBeenCalledTimes(1);
    expect(chatApi.connectChat).toHaveBeenCalledWith('the-code', 'the.state');
    expect(window.sessionStorage.getItem('grepthink:chat:connecting:discord')).toBeNull();
  });

  it('says it is connecting while the answer is on its way, with the code out of the address', async () => {
    chatApi.connectChat.mockReturnValue(new Promise(() => {}));

    open('?code=the-code&state=the.state');

    expect(await screen.findByText('Connecting Discord…')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent(/^\/app\/discord\/callback$/));
  });

  it('calls once under StrictMode', async () => {
    chatApi.connectChat.mockResolvedValue(CONNECTION);

    open('?code=the-code&state=the.state', { strict: true });

    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/app/projects/p1'));
    expect(chatApi.connectChat).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the person cancelled on Discord', '?error=access_denied&error_description=The+user+denied&state=the.state'],
    ['there is no code', '?state=the.state'],
    ['there is no state', '?code=the-code'],
    ['there is nothing at all', ''],
  ])("says Discord wasn't connected when %s, and links back to the team", async (_why, search) => {
    window.sessionStorage.setItem('grepthink:chat:connecting:discord', 'p7');

    open(search);

    expect(await screen.findByText("Discord wasn't connected.")).toBeInTheDocument();
    expect(chatApi.connectChat).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'Back to your team' })).toHaveAttribute('href', '/app/projects/p7');
    expect(screen.queryByText(/denied/)).not.toBeInTheDocument(); // Discord's words are not shown
  });

  it('links to Home when no team was remembered', async () => {
    open('?error=access_denied');

    expect(await screen.findByText("Discord wasn't connected.")).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Home' })).toHaveAttribute('href', '/app/home');
  });

  it("shows the answer's reason when finishing is refused, with the link back", async () => {
    chatApi.connectChat.mockRejectedValue(
      new ApiError(400, "This link has expired. Start again from your team's page.", 'Request failed with status 400'),
    );
    window.sessionStorage.setItem('grepthink:chat:connecting:discord', 'p7');

    open('?code=the-code&state=the.state');

    expect(await screen.findByText("Discord wasn't connected.")).toBeInTheDocument();
    expect(screen.getByText("This link has expired. Start again from your team's page.")).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to your team' })).toHaveAttribute('href', '/app/projects/p7');
    expect(chatApi.connectChat).toHaveBeenCalledTimes(1);
  });

  it('says only that it failed when the failure has no words for a person', async () => {
    chatApi.connectChat.mockRejectedValue(new TypeError('Failed to fetch'));

    open('?code=the-code&state=the.state');

    expect(await screen.findByText("Discord wasn't connected.")).toBeInTheDocument();
    expect(screen.queryByText('Failed to fetch')).not.toBeInTheDocument();
  });

  it('names the service its route is for, and links back to the team that service was asked for', async () => {
    window.sessionStorage.setItem('grepthink:chat:connecting:discord', 'p7');
    window.sessionStorage.setItem('grepthink:chat:connecting:slack', 'p8');

    open('?error=access_denied', { service: 'slack' });

    expect(await screen.findByText("Slack wasn't connected.")).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to your team' })).toHaveAttribute('href', '/app/projects/p8');
  });
});
