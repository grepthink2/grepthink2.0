import { describe, expect, it } from 'vitest';
import type { ApiNotification } from '@/lib/api';
import { announcement, bellLabel } from '../bellModel';
import {
  NOTIFICATION_KINDS,
  dayBucket,
  entriesFor,
  formatFull,
  formatWhen,
  kindOf,
  localDay,
  routeFor,
  sectionsOf,
  whereOf,
} from '../notificationsModel';

// A fixed-offset zone (UTC-8, no daylight time) and a pinned clock: Thu Nov 19, 2026, 2:30 PM there.
const ZONE = 'Etc/GMT+8';
const NOW = new Date('2026-11-19T22:30:00Z');

function note(overrides: Partial<ApiNotification> & Pick<ApiNotification, 'id'>): ApiNotification {
  return {
    type: 'join_request',
    title: 'Sam Okafor asked to join Trailhead',
    body: '',
    entity_type: 'project',
    entity_id: 'p1',
    read_at: null,
    created_at: '2026-11-19T22:00:00Z',
    class: { id: 'c1', name: 'CSE 115A' },
    team: { id: 'p1', name: 'Trailhead' },
    actor: null,
    conversation: null,
    message_count: 1,
    ...overrides,
  };
}

function message(id: string, created_at: string, overrides: Partial<ApiNotification> = {}): ApiNotification {
  return note({
    id,
    type: 'message',
    title: 'New message from Ravi Patel',
    body: 'See you at standup',
    entity_type: 'conversation',
    entity_id: 'conv-1',
    created_at,
    actor: { id: 'u-ravi', name: 'Ravi Patel', image_url: null },
    conversation: { id: 'conv-1', kind: 'team', name: 'Trailhead' },
    ...overrides,
  });
}

describe('kinds', () => {
  it('gives every type the backend sends a label, an icon and a tone', () => {
    const types: ApiNotification['type'][] = [
      'message', 'mention', 'join_request', 'join_request_unreviewed', 'join_rejected', 'project_created',
      'member_removed', 'document_finalized', 'upload_roster', 'email_undeliverable', 'complete_profile',
      'late_window_opened', 'scrum_master_rotation',
    ];
    for (const type of types) {
      expect(NOTIFICATION_KINDS[type].label).toBeTruthy();
    }
    // Every type has its own icon, so the tint is never the only cue.
    expect(new Set(types.map((t) => NOTIFICATION_KINDS[t].icon)).size).toBe(types.length);
  });

  it('falls back for a type it does not know', () => {
    expect(kindOf('something_new')).toEqual({ label: 'Notification', icon: 'bell', tone: 'neutral' });
  });
});

describe('the bell', () => {
  it('carries the real count in its name', () => {
    expect(bellLabel(0)).toBe('Notifications');
    expect(bellLabel(12)).toBe('Notifications, 12 unread');
  });

  it('announces a rise between two reads, and nothing on the first read, a fall or no change', () => {
    expect(announcement(null, 3)).toBeNull();
    expect(announcement(3, 4)).toBe('1 new notification');
    expect(announcement(3, 6)).toBe('3 new notifications');
    expect(announcement(6, 2)).toBeNull();
    expect(announcement(2, 2)).toBeNull();
  });
});

describe('when', () => {
  it('is relative under a day, then the date', () => {
    expect(formatWhen('2026-11-19T22:29:30Z', NOW, ZONE)).toBe('Just now');
    expect(formatWhen('2026-11-19T22:18:00Z', NOW, ZONE)).toBe('12 min ago');
    expect(formatWhen('2026-11-19T19:10:00Z', NOW, ZONE)).toBe('3 h ago');
    expect(formatWhen('2026-11-12T19:00:00Z', NOW, ZONE)).toBe('Nov 12');
    expect(formatWhen('2025-11-12T19:00:00Z', NOW, ZONE)).toBe('Nov 12, 2025');
    // A clock a little behind the server's never says "in the future".
    expect(formatWhen('2026-11-19T22:31:00Z', NOW, ZONE)).toBe('Just now');
  });

  it('gives the full time in the viewer\'s zone', () => {
    expect(formatFull('2026-11-19T22:12:00Z', ZONE)).toBe('Thu, Nov 19, 2:12 PM');
  });

  it('files a time under Today, Yesterday or Earlier by the viewer\'s calendar', () => {
    // 1 AM on Nov 19 there is still Today; 11 PM on Nov 18 there is Yesterday, though both are Nov 19 in UTC.
    expect(localDay('2026-11-19T09:00:00Z', ZONE)).toBe('2026-11-19');
    expect(dayBucket('2026-11-19T09:00:00Z', NOW, ZONE)).toBe('today');
    expect(dayBucket('2026-11-19T07:00:00Z', NOW, ZONE)).toBe('yesterday');
    expect(dayBucket('2026-11-17T07:00:00Z', NOW, ZONE)).toBe('earlier');
  });
});

describe('where', () => {
  it('names the class and the team', () => {
    expect(whereOf(note({ id: 'a' }))).toBe('CSE 115A · Trailhead');
    expect(whereOf(note({ id: 'b', team: null }))).toBe('CSE 115A');
  });

  it('says "Direct message" for a direct message and "Your account" for the profile reminder', () => {
    const dm = message('m', '2026-11-19T22:00:00Z', {
      class: null, team: null, conversation: { id: 'conv-2', kind: 'direct', name: '' },
    });
    expect(whereOf(dm)).toBe('Direct message');
    expect(whereOf(note({ id: 'p', type: 'complete_profile', class: null, team: null }))).toBe('Your account');
  });

  it('names a team channel by its conversation, so a TAs channel says so', () => {
    const ta = message('m', '2026-11-19T22:00:00Z', { conversation: { id: 'conv-1', kind: 'team', name: 'Trailhead · TAs' } });
    expect(whereOf(ta)).toBe('CSE 115A · Trailhead · TAs');
  });

  it('is empty for a row written before notifications named where they are from', () => {
    expect(whereOf(note({ id: 'old', class: null, team: null }))).toBe('');
  });
});

describe('where a row opens', () => {
  it('opens a message\'s conversation', () => {
    expect(routeFor(message('m', '2026-11-19T22:00:00Z'))).toEqual({ kind: 'page', path: '/app/messages/conv-1' });
  });

  it('opens a mention\'s card on its team\'s board, from its entity id alone', () => {
    const onTask = note({ id: 't', type: 'mention', entity_type: 'scrum_task', entity_id: 'p9:task-4', team: null });
    expect(routeFor(onTask)).toEqual({ kind: 'page', path: '/app/projects/p9/board?task=task-4' });
    const onStory = note({ id: 's', type: 'mention', entity_type: 'scrum_story', entity_id: 'p9:story-2' });
    expect(routeFor(onStory)).toEqual({ kind: 'page', path: '/app/projects/p9/board?story=story-2' });
    // A mention whose card cannot be read from it opens its team's board, else nothing.
    expect(routeFor(note({ id: 'x', type: 'mention', entity_type: 'scrum_task', entity_id: 'garbled' }))).toEqual({
      kind: 'page', path: '/app/projects/p1/board',
    });
    expect(routeFor(note({ id: 'y', type: 'mention', entity_type: null, entity_id: null, team: null }))).toBeNull();
  });

  it('opens the requests window on the side the notice is about, in its class', () => {
    const inClass = { class: { id: 'c2', name: 'CSE 115B' } };
    expect(routeFor(note({ id: 'a', type: 'join_request', ...inClass }))).toEqual({
      kind: 'page', path: '/app/home', state: { openRequests: 'incoming' }, classId: 'c2',
    });
    expect(routeFor(note({ id: 'b', type: 'join_rejected', ...inClass }))).toEqual({
      kind: 'page', path: '/app/home', state: { openRequests: 'outgoing' }, classId: 'c2',
    });
    // A row written before notifications recorded their class opens in the selected one, as before.
    expect(routeFor(note({ id: 'c', type: 'join_rejected', class: null }))).toEqual({
      kind: 'page', path: '/app/home', state: { openRequests: 'outgoing' },
    });
  });

  it('opens the team\'s page for an unreviewed request, a new team, a teammate who left and a nudge to rotate the scrum master', () => {
    for (const type of ['join_request_unreviewed', 'project_created', 'member_removed', 'scrum_master_rotation'] as const) {
      expect(routeFor(note({ id: type, type }))).toEqual({ kind: 'page', path: '/app/projects/p1' });
    }
    expect(routeFor(note({ id: 'gone', type: 'member_removed', entity_type: null, entity_id: null, team: null }))).toBeNull();
  });

  it('opens a handed-in document by its id', () => {
    const doc = note({ id: 'd', type: 'document_finalized', entity_type: 'document', entity_id: 'doc-1' });
    expect(routeFor(doc)).toEqual({ kind: 'page', path: '/app/documents/doc-1' });
  });

  it('opens a class notice on that class\'s page, naming the class to select', () => {
    for (const type of ['upload_roster', 'email_undeliverable'] as const) {
      expect(routeFor(note({ id: type, type, entity_type: 'class', entity_id: 'c2' }))).toEqual({
        kind: 'page', path: '/app/roster', classId: 'c2',
      });
    }
    expect(routeFor(note({ id: 'l', type: 'late_window_opened', entity_type: 'class', entity_id: 'c2' }))).toEqual({
      kind: 'page', path: '/app/assignments', classId: 'c2',
    });
    expect(routeFor(note({ id: 'nil', type: 'upload_roster', entity_type: null, entity_id: null }))).toBeNull();
  });

  it('opens Settings on Profile for the profile reminder', () => {
    expect(routeFor(note({ id: 'p', type: 'complete_profile' }))).toEqual({ kind: 'settings', section: 'profile' });
  });
});

describe('entries', () => {
  it('lists only unread notifications in Unread, one row each', () => {
    const list = [
      note({ id: 'a', created_at: '2026-11-19T22:00:00Z' }),
      note({ id: 'b', created_at: '2026-11-19T21:00:00Z', read_at: '2026-11-19T21:30:00Z' }),
    ];
    const entries = entriesFor(list, 'unread', { timeZone: ZONE });
    expect(entries.map((e) => e.key)).toEqual(['a']);
    expect(entries[0]).toMatchObject({ ids: ['a'], unreadIds: ['a'], unread: true, grouped: false });
  });

  it('keeps a message row\'s own title while it stands for one message', () => {
    const [entry] = entriesFor([message('m1', '2026-11-19T22:00:00Z')], 'unread', { timeZone: ZONE });
    expect(entry.title).toBe('New message from Ravi Patel');
    expect(entry.body).toBe('See you at standup');
    expect(entry.sender).toBeNull();
  });

  it('words a row that counts several messages from the count and the conversation', () => {
    const team = message('m1', '2026-11-19T22:00:00Z', { message_count: 3 });
    const [inTeam] = entriesFor([team], 'unread', { timeZone: ZONE });
    expect(inTeam.title).toBe('3 new messages in Trailhead');
    expect(inTeam.sender).toBe('Ravi Patel');
    expect(inTeam.body).toBe('See you at standup');

    const dm = message('m2', '2026-11-19T22:00:00Z', {
      message_count: 2, class: null, team: null, conversation: { id: 'conv-2', kind: 'direct', name: '' },
    });
    expect(entriesFor([dm], 'unread', { timeZone: ZONE })[0].title).toBe('2 new messages from Ravi Patel');

    // Read, in All, the messages are no longer new.
    const read = { ...team, read_at: '2026-11-19T22:10:00Z' };
    expect(entriesFor([read], 'all', { timeZone: ZONE })[0].title).toBe('3 messages in Trailhead');
  });

  it('names the sender from an older row\'s title when no actor was recorded, and never invents one', () => {
    const old = message('m1', '2026-11-19T22:00:00Z', { message_count: 2, actor: null, conversation: null, class: null, team: null });
    expect(entriesFor([old], 'unread', { timeZone: ZONE })[0]).toMatchObject({ title: '2 new messages from Ravi Patel', sender: 'Ravi Patel' });
    const nameless = message('m2', '2026-11-19T22:00:00Z', {
      message_count: 2, title: 'New message from Someone', actor: { id: 'u', name: '', image_url: null }, conversation: null,
    });
    expect(entriesFor([nameless], 'unread', { timeZone: ZONE })[0]).toMatchObject({ title: '2 new messages', sender: null });
  });

  it('folds a conversation\'s rows of one local day into one row in All, adding their counts', () => {
    const list = [
      message('m3', '2026-11-19T22:00:00Z', { message_count: 2 }), // unread, the latest
      note({ id: 'j', created_at: '2026-11-19T21:30:00Z' }),
      message('m2', '2026-11-19T20:00:00Z', { read_at: '2026-11-19T20:30:00Z', actor: { id: 'u-ash', name: 'Ashton Liu', image_url: null } }),
      // 11 PM on Nov 18 in the viewer's zone: the day before, though Nov 19 in UTC.
      message('m1', '2026-11-19T07:00:00Z', { read_at: '2026-11-19T07:30:00Z' }),
    ];
    const entries = entriesFor(list, 'all', { timeZone: ZONE });
    expect(entries.map((e) => e.ids)).toEqual([['m3', 'm2'], ['j'], ['m1']]);
    const [group] = entries;
    // While any of it is unread, the row counts the new messages only.
    expect(group).toMatchObject({
      grouped: true,
      count: 2,
      unread: true,
      unreadIds: ['m3'],
      title: '2 new messages in Trailhead',
      sender: 'Ravi Patel',
      created_at: '2026-11-19T22:00:00Z',
    });
    expect(group.route).toEqual({ kind: 'page', path: '/app/messages/conv-1' });
    // Read, the fold stays one row.
    const allRead = list.map((n) => ({ ...n, read_at: n.read_at ?? '2026-11-19T22:20:00Z' }));
    expect(entriesFor(allRead, 'all', { timeZone: ZONE })[0]).toMatchObject({ unread: false, unreadIds: [], title: '3 messages in Trailhead' });
  });

  it('says one new message among read ones as that message, not as the fold\'s total', () => {
    const list = [
      message('m5', '2026-11-19T22:00:00Z', { title: 'New message from Ashton Liu', actor: { id: 'u-ash', name: 'Ashton Liu', image_url: null } }),
      message('m4', '2026-11-19T21:00:00Z', { read_at: '2026-11-19T21:10:00Z', message_count: 4 }),
    ];
    const [entry] = entriesFor(list, 'all', { timeZone: ZONE });
    expect(entry).toMatchObject({ grouped: true, count: 1, title: 'New message from Ashton Liu', sender: null, ids: ['m5', 'm4'] });
  });

  it('folds nothing but messages, and nothing in Unread', () => {
    const mentions = [
      note({ id: 'a', type: 'mention', entity_type: 'scrum_task', entity_id: 'p1:t1' }),
      note({ id: 'b', type: 'mention', entity_type: 'scrum_task', entity_id: 'p1:t1', created_at: '2026-11-19T21:00:00Z' }),
    ];
    expect(entriesFor(mentions, 'all', { timeZone: ZONE })).toHaveLength(2);
  });

  it('sorts newest first, and rows that share an instant by id', () => {
    const list = [
      note({ id: 'a', created_at: '2026-11-18T10:00:00Z' }),
      note({ id: 'b', created_at: '2026-11-19T10:00:00Z' }),
      note({ id: 'c', created_at: '2026-11-19T10:00:00Z' }),
    ];
    expect(entriesFor(list, 'all', { timeZone: ZONE }).map((e) => e.key)).toEqual(['c', 'b', 'a']);
  });

  it('puts the entries under day labels, keeping their index in the list', () => {
    const list = [
      note({ id: 'a', created_at: '2026-11-19T22:00:00Z' }),
      note({ id: 'b', created_at: '2026-11-19T20:00:00Z' }),
      note({ id: 'c', created_at: '2026-11-18T20:00:00Z' }),
      note({ id: 'd', created_at: '2026-11-02T20:00:00Z' }),
    ];
    const sections = sectionsOf(entriesFor(list, 'all', { timeZone: ZONE }), NOW, ZONE);
    expect(sections.map((s) => [s.label, s.rows.map((r) => [r.entry.key, r.index])])).toEqual([
      ['Today', [['a', 0], ['b', 1]]],
      ['Yesterday', [['c', 2]]],
      ['Earlier', [['d', 3]]],
    ]);
  });
});
