import { describe, expect, it } from 'vitest';
import {
  applyIncoming, applyLatestPage, messageKey, prependOlder, reconcileOptimistic, type ThreadMessage,
} from '../threadReducer';
import type { ApiMessage } from '@/lib/api';

const m = (id: string, at: string): ApiMessage =>
  ({ id, sender_id: 's', body: 'b', created_at: at });

describe('threadReducer', () => {
  it('reconcileOptimistic swaps temp for server row, deduping the echo', () => {
    const prev = [m('temp-1', '1')];
    const real = m('server-1', '1');
    const next = reconcileOptimistic(prev, 'temp-1', real);
    expect(next.map(x => x.id)).toEqual(['server-1']);
    // realtime echo of the same row later is a no-op
    expect(applyIncoming(next, real)).toBe(next);
  });

  it('prependOlder puts older page first and dedupes overlap', () => {
    const cur = [m('c', '3'), m('d', '4')];
    const older = [m('a', '1'), m('b', '2'), m('c', '3')]; // overlap on c
    expect(prependOlder(cur, older).map(x => x.id)).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('applyIncoming — own-echo dedupe (group-send double render)', () => {
  const me = 'me-1';
  const pending = (body: string): ApiMessage =>
    ({ id: `temp-${body}`, sender_id: me, body, created_at: '2026-01-01T00:00:00+00:00' });
  const server = (id: string, body: string, sender = me): ApiMessage =>
    ({ id, sender_id: sender, body, created_at: '2026-01-01T00:00:01+00:00' });

  it('swaps my pending temp for the echoed server row instead of duplicating', () => {
    const prev = [pending('hello team')];
    const next = applyIncoming(prev, server('srv-1', 'hello team'), me);
    expect(next).toHaveLength(1);                 // <- was 2 before the fix
    expect(next[0].id).toBe('srv-1');
  });

  it('still appends messages from other people', () => {
    const prev = [pending('mine')];
    const next = applyIncoming(prev, server('srv-2', 'theirs', 'someone-else'), me);
    expect(next.map(m => m.id)).toEqual(['temp-mine', 'srv-2']);
  });

  it('is a no-op when the row is already present', () => {
    const prev = [server('srv-3', 'x')];
    expect(applyIncoming(prev, server('srv-3', 'x'), me)).toBe(prev);
  });

  it('confirmOptimistic after an echo-swap leaves exactly one copy', () => {
    const real = server('srv-4', 'ack me');
    const afterEcho = applyIncoming([pending('ack me')], real, me);
    const afterAck = reconcileOptimistic(afterEcho, 'temp-ack me', real);
    expect(afterAck.map(m => m.id)).toEqual(['srv-4']);
  });
});

describe('one bubble from sending to sent', () => {
  const mine = (id: string, body = 'ok'): ApiMessage => ({ id, sender_id: 'me', body, created_at: '2026-01-01T00:00:00Z' });
  const shown = (list: ThreadMessage[]) => list.map((message) => [messageKey(message), message.id]);

  it('keeps each bubble with its own message when the same words, sent twice, come back out of order', () => {
    const sending = [mine('temp-1'), mine('temp-2')];
    const echoed = applyIncoming(sending, mine('second'), 'me');
    expect(shown(echoed)).toEqual([['temp-1', 'second'], ['temp-2', 'temp-2']]);
    const firstAnswered = reconcileOptimistic(echoed, 'temp-1', mine('first'));
    expect(shown(firstAnswered)).toEqual([['temp-1', 'first'], ['temp-2', 'second']]);
    expect(shown(reconcileOptimistic(firstAnswered, 'temp-2', mine('second')))).toEqual([['temp-1', 'first'], ['temp-2', 'second']]);
  });

  it('answers different words out of order, each in its own bubble', () => {
    const sending = [mine('temp-1', 'one'), mine('temp-2', 'two')];
    const second = reconcileOptimistic(sending, 'temp-2', mine('b', 'two'));
    expect(shown(reconcileOptimistic(second, 'temp-1', mine('a', 'one')))).toEqual([['temp-1', 'a'], ['temp-2', 'b']]);
  });

  it('gives a message that failed to nobody: the same words sent again are a new one', () => {
    const failed: ThreadMessage = { ...mine('temp-1'), failed: true };
    expect(shown(applyIncoming([failed], mine('a'), 'me'))).toEqual([['temp-1', 'temp-1'], ['a', 'a']]);
  });

  it('keeps the bubbles through a page asked for again', () => {
    const sent = reconcileOptimistic([mine('temp-1')], 'temp-1', mine('a'));
    const next = applyLatestPage([...sent, mine('temp-2'), mine('temp-3', 'later')], [m('old', '0'), mine('a'), mine('b')]);
    expect(shown(next)).toEqual([['old', 'old'], ['temp-1', 'a'], ['temp-2', 'b'], ['temp-3', 'temp-3']]);
  });

  it('never takes an old message with the same words for the one being sent', () => {
    const sending: ThreadMessage = { ...mine('temp-1'), created_at: '2026-12-28T12:00:00Z', arrival: 'sent' };
    const old = { ...mine('old'), created_at: '2026-10-02T12:00:00Z' };
    const later = { ...m('later', '2026-10-03T12:00:00Z') };
    const loaded = applyLatestPage([sending], [old, later]);
    expect(shown(loaded)).toEqual([['old', 'old'], ['later', 'later'], ['temp-1', 'temp-1']]);
    const real = { ...mine('new'), created_at: '2026-12-28T12:00:01Z' };
    expect(shown(reconcileOptimistic(loaded, 'temp-1', real))).toEqual([['old', 'old'], ['later', 'later'], ['temp-1', 'new']]);
  });

  it('leaves the same words sent from elsewhere where they are, once its own answer comes', () => {
    const echoed = applyIncoming([mine('temp-1')], mine('elsewhere'), 'me');
    expect(shown(reconcileOptimistic(echoed, 'temp-1', mine('real')))).toEqual([['elsewhere', 'elsewhere'], ['temp-1', 'real']]);
  });

  it('keeps what joined the thread after the server read the page', () => {
    const at = (id: string, created_at: string) => ({ ...mine(id), created_at });
    const thread = applyIncoming(
      reconcileOptimistic([at('temp-1', '2026-12-28T12:00:00Z')], 'temp-1', at('a', '2026-12-28T12:00:00Z')).map((one) => ({ ...one, arrival: 'sent' as const })),
      { ...at('b', '2026-12-28T12:01:00Z'), sender_id: 'u2' }, 'me');
    expect(shown(applyLatestPage(thread, [at('old', '2026-12-28T11:00:00Z')]))).toEqual([['old', 'old'], ['temp-1', 'a'], ['b', 'b']]);
  });
});
