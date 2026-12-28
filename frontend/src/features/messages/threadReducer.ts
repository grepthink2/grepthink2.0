import type { ApiMessage } from '@/lib/api';

/** A message of the open thread, with what the page alone knows of it. */
export interface ThreadMessage extends ApiMessage {
  /** The temporary id one of my messages was sent under, kept once it has the server's. */
  clientId?: string;
  /** It joined an open thread, sent here or by itself: its bubble arrives. Left out for one that was loaded. */
  arrival?: 'sent' | 'live';
  /** It could not be sent, and is on its way out of the thread. */
  failed?: boolean;
}

/** A message's React key: the same from sending to sent, so its bubble is never built again. */
export const messageKey = (m: ThreadMessage): string => m.clientId ?? m.id;

/** True for the client-side ids minted by addOptimisticMessage. */
export const isPending = (m: ThreadMessage): boolean => m.id.startsWith('temp-');

/** The server's row in the bubble that already shows the message. */
const inPlaceOf = (shown: ThreadMessage, row: ApiMessage): ThreadMessage =>
  ({ ...row, clientId: messageKey(shown), arrival: shown.arrival });

const replaceAt = (list: ThreadMessage[], at: number, m: ThreadMessage) => list.map((was, i) => (i === at ? m : was));

/** One of my messages still being sent, that `row` may be the server's copy of. */
const waitingFor = (row: ApiMessage) => (m: ThreadMessage): boolean =>
  isPending(m) && !m.failed && m.sender_id === row.sender_id && m.body === row.body;

/**
 * Apply a realtime INSERT.
 *
 * When the row is the echo of one of MY still-pending optimistic sends, swap
 * it into the temp's slot instead of appending. Otherwise the bubble renders
 * twice — temp + server row — until the POST response arrives to retire the
 * temp, which is exactly the flicker users see in group channels: send_message
 * fans notifications out to every participant before it returns, so the more
 * people in the channel, the slower the ack and the wider the double-render
 * window. Matching on (sender, body) is safe because the pairing only has to
 * survive until the ack; if we guess wrong, reconcileOptimistic still
 * converges on the server row.
 */
export function applyIncoming(
  prev: ThreadMessage[],
  msg: ApiMessage,
  meId?: string,
): ThreadMessage[] {
  if (prev.some(x => x.id === msg.id)) return prev;
  if (meId && msg.sender_id === meId) {
    const idx = prev.findIndex(waitingFor(msg));
    if (idx !== -1) return replaceAt(prev, idx, inPlaceOf(prev[idx], msg));
  }
  return [...prev, { ...msg, arrival: 'live' }];
}

/** Replace an optimistic temp message with the server row (or append if the
 *  temp was already dropped), never duplicating the server id. */
export function reconcileOptimistic(
  prev: ThreadMessage[],
  tempId: string,
  real: ApiMessage,
): ThreadMessage[] {
  if (prev.some(x => x.id === real.id)) {
    return prev.filter(x => x.id !== tempId);
  }
  const idx = prev.findIndex(x => messageKey(x) === tempId);
  if (idx === -1) return [...prev, real];
  const next = replaceAt(prev, idx, inPlaceOf(prev[idx], real));
  const other = prev[idx];
  if (isPending(other)) return next;
  // Two messages with the same words, answered out of order: this bubble had taken the other one's row, which goes to
  // the bubble still waiting for it.
  const waiting = next.findIndex(waitingFor(other));
  return waiting === -1 ? [...next, { ...other, clientId: undefined }] : replaceAt(next, waiting, inPlaceOf(next[waiting], other));
}

/**
 * The latest page, asked for again (the live connection came back), in place of what is shown. A message sent from here
 * keeps its bubble, and one still being sent stays until its own answer comes.
 */
export function applyLatestPage(prev: ThreadMessage[], page: ApiMessage[]): ThreadMessage[] {
  const shown = new Map(prev.map(m => [m.id, m]));
  let next = page.map((row): ThreadMessage => {
    const was = shown.get(row.id);
    return was?.clientId ? inPlaceOf(was, row) : row;
  });
  for (const m of prev.filter(isPending)) {
    const idx = m.failed ? -1 : next.findIndex(row => !shown.has(row.id) && !row.clientId && waitingFor(row)(m));
    next = idx === -1 ? [...next, m] : replaceAt(next, idx, inPlaceOf(m, next[idx]));
  }
  return next;
}

/** Prepend an older (chronological) page, dropping any overlap with the
 *  current window. */
export function prependOlder(prev: ThreadMessage[], older: ApiMessage[]): ThreadMessage[] {
  const seen = new Set(prev.map(x => x.id));
  return [...older.filter(x => !seen.has(x.id)), ...prev];
}
