/**
 * A team's chat connections, one per service. Not spread into the `api` object in lib/api.ts, which
 * the shell carries in the first download: only the team page's chat card and the installs' callback
 * routes call these, all lazy chunks, so they load with them.
 */
import { apiRequest } from './client';
import type { ApiChatConnection, ChatProvider, ChatToggle } from './types';

export const chatApi = {
  /** An entry for each service this server has, connected or not. Empty: none is set up. Team members only. */
  getChatConnections: async (projectId: string) => {
    return apiRequest<{ connections: ApiChatConnection[] }>(`/api/projects/${projectId}/chat`);
  },

  /** The service's install address for this team: send the browser there. */
  getChatAuthorizeUrl: async (projectId: string, provider: ChatProvider) => {
    return apiRequest<{ url: string }>(`/api/projects/${projectId}/chat/${provider}/authorize`, { method: 'POST' });
  },

  /**
   * Finishes an install with what the service handed the callback. The service and the team come
   * from the signed `state`, and the answer names them (`provider`, `project_id`).
   */
  connectChat: async (code: string, state: string) => {
    return apiRequest<ApiChatConnection>('/api/chat/connections', {
      method: 'POST',
      body: JSON.stringify({ code, state }),
    });
  },

  /** Switches one service's reminder kinds on or off; a kind not named stays as it is. */
  updateChatToggles: async (projectId: string, provider: ChatProvider, toggles: Partial<Record<ChatToggle, boolean>>) => {
    return apiRequest<ApiChatConnection>(`/api/projects/${projectId}/chat/${provider}`, {
      method: 'PATCH',
      body: JSON.stringify({ toggles }),
    });
  },

  /** Disconnects the team from one service (204): nothing more is posted to that channel. */
  disconnectChat: async (projectId: string, provider: ChatProvider) => {
    return apiRequest<void>(`/api/projects/${projectId}/chat/${provider}`, { method: 'DELETE' });
  },

  /** Posts "GrepThink is connected to this channel." to the team's channel. */
  sendChatTest: async (projectId: string, provider: ChatProvider) => {
    return apiRequest<{ sent: boolean }>(`/api/projects/${projectId}/chat/${provider}/test`, { method: 'POST' });
  },
};
