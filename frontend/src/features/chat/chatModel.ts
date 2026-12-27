/**
 * What the team page's chat card, its settings dialog and the installs' callback routes share: the
 * services and what each is called, the reminder kinds and when each is posted, the team an install
 * was started for, and a failed request's words.
 */
import type { ComponentType } from 'react';
import { DiscordIcon, SlackIcon } from '@components/icons/BrandIcons';
import type { ApiChatConnection, ChatProvider, ChatToggle } from '@/lib/api/types';

export interface ProviderWords {
  /** The service's name, wherever a person reads it. */
  label: string;
  /** Its mark, in the text colour around it. Decoration: the name is always beside it. */
  Icon: ComponentType<{ size?: number }>;
  /** Who can connect it, under the Connect button's introduction. */
  connectNote: string;
}

/** The services the web client can show. The API says which of them this server has, and in what order. */
export const PROVIDERS: Record<ChatProvider, ProviderWords> = {
  discord: {
    label: 'Discord',
    Icon: DiscordIcon,
    connectNote: 'Whoever connects it needs the Manage Server permission in that Discord server.',
  },
  slack: {
    label: 'Slack',
    Icon: SlackIcon,
    connectNote: 'Your workspace may ask an owner to approve GrepThink first.',
  },
};

/** The connections this client can show: one for a service it does not know yet is left out. */
export function knownConnections(connections: ApiChatConnection[]): ApiChatConnection[] {
  return connections.filter(({ provider }) => Object.hasOwn(PROVIDERS, provider));
}

/** Where the dialog opens: the first connected service, else the first. */
export function firstTab(connections: ApiChatConnection[]): ChatProvider | null {
  return (connections.find(({ connected }) => connected) ?? connections[0])?.provider ?? null;
}

/**
 * The reminder kinds, in the dialog's order, each with when it is posted. The words repeat the "Due"
 * column of "The windows" in docs/agents/chat.md (the backend's fixed times, in the school's zone):
 * change both when a rule there changes. A deadline follows `outbox.reminders.remind_from`.
 */
export const TOGGLES: { key: ChatToggle; label: string; when: string }[] = [
  { key: 'ta_meetings', label: 'TA meetings', when: '1 hour before' },
  { key: 'team_meetings', label: 'Team meetings', when: '1 hour before' },
  { key: 'final_review', label: 'Final review', when: 'The day before, and 1 hour before' },
  {
    key: 'deadlines',
    label: 'Deadlines',
    when: '9 AM campus time on the last day, or the day before for one closing before 11 AM',
  },
  { key: 'sprints', label: 'Sprint start and end', when: '9 AM that day' },
];

/** The card's few words about a connected service: how many of the kinds the channel gets. */
export function remindersSummary(toggles: Record<ChatToggle, boolean>): string {
  const on = TOGGLES.filter(({ key }) => toggles[key]).length;
  if (on === TOGGLES.length) return 'All reminders are on.';
  if (on === 0) return 'All reminders are off.';
  return `${on} of ${TOGGLES.length} reminders are on.`;
}

/**
 * Where the team's id waits while the browser is at the service, for each service. It only decides where "Back to your
 * team" points when the install does not finish; the team an install connects comes from the
 * signed state, never from here.
 */
const connectingKey = (provider: ChatProvider) => `grepthink:chat:connecting:${provider}`;
/** An id that can sit in a path: the stored value becomes part of a link. */
const ID = /^[0-9a-zA-Z-]{1,64}$/;

/** Remember the team a Connect button was clicked for. A browser that refuses storage loses only the link back. */
export function rememberConnectingTeam(provider: ChatProvider, projectId: string): void {
  try {
    window.sessionStorage.setItem(connectingKey(provider), projectId);
  } catch {
    // Private mode, or storage turned off.
  }
}

/** The team the last install with this service was started for in this tab, or null. */
export function recallConnectingTeam(provider: ChatProvider): string | null {
  try {
    const stored = window.sessionStorage.getItem(connectingKey(provider));
    return stored && ID.test(stored) ? stored : null;
  } catch {
    return null;
  }
}

export function forgetConnectingTeam(provider: ChatProvider): void {
  try {
    window.sessionStorage.removeItem(connectingKey(provider));
  } catch {
    // Nothing to forget.
  }
}

/**
 * A failed request's words for the person: the backend's `detail` for a refusal it explains (a
 * 4xx or a 502/503 with text), else `fallback`. Never a status code, "Internal server error" or the
 * browser's own "Failed to fetch".
 */
export function problemOf(err: unknown, fallback: string): string {
  const { status, detail } = (err ?? {}) as { status?: unknown; detail?: unknown };
  if (typeof status !== 'number' || typeof detail !== 'string' || !detail) return fallback;
  return (status >= 400 && status < 500) || status === 502 || status === 503 ? detail : fallback;
}
