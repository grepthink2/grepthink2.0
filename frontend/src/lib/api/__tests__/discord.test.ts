import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiDiscordConnection } from '../types';

const apiRequest = vi.hoisted(() => vi.fn());
vi.mock('../client', () => ({ apiRequest }));

import { discordApi } from '../discord';

const CONNECTION: ApiDiscordConnection = {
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

describe('discordApi', () => {
  it("reads a team's connection", async () => {
    await expect(discordApi.getDiscordConnection('p1')).resolves.toEqual(CONNECTION);
    expect(apiRequest).toHaveBeenCalledWith('/api/projects/p1/discord');
  });

  it("asks for Discord's install address", async () => {
    apiRequest.mockResolvedValue({ url: 'https://discord.com/oauth2/authorize?x=1' });
    await expect(discordApi.getDiscordAuthorizeUrl('p1')).resolves.toEqual({ url: 'https://discord.com/oauth2/authorize?x=1' });
    expect(apiRequest).toHaveBeenCalledWith('/api/projects/p1/discord/authorize', { method: 'POST' });
  });

  it('finishes an install at the one address that names no team', async () => {
    await expect(discordApi.connectDiscord('the-code', 'the.state')).resolves.toEqual(CONNECTION);
    const [path, init] = apiRequest.mock.calls[0];
    expect(path).toBe('/api/discord/connections');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ code: 'the-code', state: 'the.state' });
  });

  it('sends only the toggles that change', async () => {
    await discordApi.updateDiscordToggles('p1', { deadlines: false });
    const [path, init] = apiRequest.mock.calls[0];
    expect(path).toBe('/api/projects/p1/discord');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual({ toggles: { deadlines: false } });
  });

  it('disconnects', async () => {
    apiRequest.mockResolvedValue(undefined);
    await discordApi.disconnectDiscord('p1');
    expect(apiRequest).toHaveBeenCalledWith('/api/projects/p1/discord', { method: 'DELETE' });
  });

  it('asks for the test message', async () => {
    apiRequest.mockResolvedValue({ sent: true });
    await expect(discordApi.sendDiscordTest('p1')).resolves.toEqual({ sent: true });
    expect(apiRequest).toHaveBeenCalledWith('/api/projects/p1/discord/test', { method: 'POST' });
  });
});
