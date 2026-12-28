import { vi } from 'vitest';
import type { IncomingMessageRow } from '../inboxReducer';

interface FakeChannel {
  name: string;
  /** `column=eq.value`, or none for every row. */
  filter?: string;
  onInsert: (payload: { new: IncomingMessageRow }) => void;
  onStatus: (status: string) => void;
}

/** The channels open now, in the order they were opened. */
export const channels: FakeChannel[] = [];

/** Stands in for `@/lib/supabaseClient`: a channel reports only what a test sends through it. */
export const supabase = {
  channel: vi.fn((name: string) => {
    const channel: FakeChannel = { name, onInsert: () => {}, onStatus: () => {} };
    const api = {
      channel,
      on: (
        type: string,
        { event, schema, table, filter }: { event: string; schema: string; table: string; filter?: string },
        onInsert: FakeChannel['onInsert'],
      ) => {
        // Supabase takes a wrong one too, and then no message ever comes.
        const asked = [type, event, schema, table].join(' ');
        if (asked !== 'postgres_changes INSERT public messages') throw new Error(`no new messages come to ${asked}`);
        Object.assign(channel, { filter, onInsert });
        return api;
      },
      subscribe: (onStatus: FakeChannel['onStatus']) => {
        channel.onStatus = onStatus;
        channels.push(channel);
        return api;
      },
    };
    return api;
  }),
  removeChannel: vi.fn(({ channel }: { channel: FakeChannel }) => {
    channels.splice(channels.indexOf(channel), 1);
  }),
  realtime: { setAuth: vi.fn() },
};

/** A new row in `messages`, sent to every open channel whose filter lets it through. */
export function insertMessage(row: IncomingMessageRow): void {
  for (const channel of [...channels]) {
    if (!channel.filter || channel.filter === `conversation_id=eq.${row.conversation_id}`) channel.onInsert({ new: row });
  }
}

/** Tells one open channel its status, as Supabase does when it connects or reconnects. */
export function setStatus(name: string, status: string): void {
  const channel = channels.find((c) => c.name === name);
  if (!channel) throw new Error(`no open channel ${name}`);
  channel.onStatus(status);
}

export function resetRealtime(): void {
  channels.length = 0;
  vi.clearAllMocks();
}
