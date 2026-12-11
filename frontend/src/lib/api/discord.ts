/**
 * A team's Discord connection. Not spread into the `api` object in lib/api.ts, which the shell
 * carries in the first download: only the team page's Discord card and the install's callback
 * route call these, both lazy chunks, so they load with them.
 */
import { apiRequest } from './client';
import type { ApiDiscordConnection, DiscordToggle } from './types';

export const discordApi = {
  /** The team's connection, or that it has none. A 404 means the feature is off. Team members only. */
  getDiscordConnection: async (projectId: string) => {
    return apiRequest<ApiDiscordConnection>(`/api/projects/${projectId}/discord`);
  },

  /** Discord's install address for this team: send the browser there. */
  getDiscordAuthorizeUrl: async (projectId: string) => {
    return apiRequest<{ url: string }>(`/api/projects/${projectId}/discord/authorize`, { method: 'POST' });
  },

  /**
   * Finishes an install with what Discord handed the callback. The team comes from the signed
   * `state`, and the answer names it (`project_id`).
   */
  connectDiscord: async (code: string, state: string) => {
    return apiRequest<ApiDiscordConnection>('/api/discord/connections', {
      method: 'POST',
      body: JSON.stringify({ code, state }),
    });
  },

  /** Switches reminder kinds on or off; a kind not named stays as it is. */
  updateDiscordToggles: async (projectId: string, toggles: Partial<Record<DiscordToggle, boolean>>) => {
    return apiRequest<ApiDiscordConnection>(`/api/projects/${projectId}/discord`, {
      method: 'PATCH',
      body: JSON.stringify({ toggles }),
    });
  },

  /** Disconnects the team (204): nothing more is posted to the channel. */
  disconnectDiscord: async (projectId: string) => {
    return apiRequest<void>(`/api/projects/${projectId}/discord`, { method: 'DELETE' });
  },

  /** Posts "GrepThink is connected to this channel." to the team's channel. */
  sendDiscordTest: async (projectId: string) => {
    return apiRequest<{ sent: boolean }>(`/api/projects/${projectId}/discord/test`, { method: 'POST' });
  },
};
