import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiChatConnection } from '../types';

const apiRequest = vi.hoisted(() => vi.fn());
vi.mock('../client', () => ({ apiRequest }));

import { chatApi } from '../chat';

const CONNECTION: ApiChatConnection = {
  provider: 'discord',
  project_id: 'p1',
  connected: true,
  state: 'active',
  sending: false,
  channel_url: 'https://discord.com/channels/1/2',
  connected_at: '2026-10-01T17:00:00+00:00',
  toggles: { ta_meetings: true, team_meetings: true, final_review: true, deadlines: true, sprints: true },
};

beforeEach(() => {
  apiRequest.mockReset();
  apiRequest.mockResolvedValue(CONNECTION);
});

describe('chatApi', () => {
  it("reads a team's connections", async () => {
    apiRequest.mockResolvedValue({ connections: [CONNECTION] });
    await expect(chatApi.getChatConnections('p1')).resolves.toEqual({ connections: [CONNECTION] });
    expect(apiRequest).toHaveBeenCalledWith('/api/projects/p1/chat');
  });

  it("asks for the service's install address", async () => {
    apiRequest.mockResolvedValue({ url: 'https://discord.com/oauth2/authorize?x=1' });
    await expect(chatApi.getChatAuthorizeUrl('p1', 'discord')).resolves.toEqual({ url: 'https://discord.com/oauth2/authorize?x=1' });
    expect(apiRequest).toHaveBeenCalledWith('/api/projects/p1/chat/discord/authorize', { method: 'POST' });
  });

  it('finishes an install at the one address that names no team', async () => {
    await expect(chatApi.connectChat('the-code', 'the.state')).resolves.toEqual(CONNECTION);
    const [path, init] = apiRequest.mock.calls[0];
    expect(path).toBe('/api/chat/connections');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ code: 'the-code', state: 'the.state' });
  });

  it('sends only the toggles that change', async () => {
    await chatApi.updateChatToggles('p1', 'slack', { deadlines: false });
    const [path, init] = apiRequest.mock.calls[0];
    expect(path).toBe('/api/projects/p1/chat/slack');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual({ toggles: { deadlines: false } });
  });

  it('disconnects', async () => {
    apiRequest.mockResolvedValue(undefined);
    await chatApi.disconnectChat('p1', 'discord');
    expect(apiRequest).toHaveBeenCalledWith('/api/projects/p1/chat/discord', { method: 'DELETE' });
  });

  it('asks for the test message', async () => {
    apiRequest.mockResolvedValue({ sent: true });
    await expect(chatApi.sendChatTest('p1', 'discord')).resolves.toEqual({ sent: true });
    expect(apiRequest).toHaveBeenCalledWith('/api/projects/p1/chat/discord/test', { method: 'POST' });
  });
});
