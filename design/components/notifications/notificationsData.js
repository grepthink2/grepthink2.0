/* Sample notifications for the notifications galleries and screens (2026-11-19). Not ported.
   Titles and bodies are the backend's own templates (app/notifications/controller.py); `actor`, `class`, `team` and `conversation`
   are the fields the design asks the API to add (design_handoff_notifications_and_profiles/NOTES.md §3). The clock is pinned to
   Thu Nov 19, 2026, 2:30 PM in Santa Cruz, and times show in America/Los_Angeles. */
(function () {
  const NOW = '2026-11-19T22:30:00.000Z';
  const ZONE = 'America/Los_Angeles';
  const t0 = new Date(NOW).getTime();
  const ago = (min) => new Date(t0 - min * 60000).toISOString();
  const H = 60, D = 1440;
  const C115A = { id: 'c-115a', name: 'CSE 115A' };
  const C115B = { id: 'c-115b', name: 'CSE 115B' };
  const C115C = { id: 'c-115c', name: 'CSE 115C' };
  const TRAILHEAD = { id: 'p-trailhead', name: 'Trailhead' };
  const NIGHT_OWLS = { id: 'p-night-owls', name: 'Night Owls' };
  const CAMPUS_EATS = { id: 'p-campus-eats', name: 'Campus Eats' };
  const PIXEL = { id: 'p-pixel-pushers', name: 'Pixel Pushers' };
  const BIKES = { id: 'p-bike-share', name: 'Bike Share Map' };
  const TEAM_CHAT = { id: 'conv-trailhead', name: 'Trailhead', kind: 'team' };
  const DM_JORDAN = { id: 'conv-dm-jordan', name: 'Jordan Lee', kind: 'direct' };
  const CLASS_CHAT = { id: 'conv-115a-general', name: '#general', kind: 'class' };
  const person = (id, name) => ({ id, name, image_url: null });
  const RAVI = person('u-ravi', 'Ravi Patel');
  const ASHTON = person('u-ashton', 'Ashton Liu');
  const JORDAN = person('u-jordan', 'Jordan Lee');
  const SAM = person('u-sam', 'Sam Okafor');
  const PRIYA_N = person('u-priya-n', 'Priya Nair');
  const LENA_O = person('u-lena-o', 'Lena Ortiz');
  const DIEGO = person('u-diego', 'Diego Ramos');

  const n = (id, minutesAgo, type, title, body, extra) => Object.assign({
    id, type, title, body, entity_type: null, entity_id: null, read_at: null, created_at: ago(minutesAgo),
    actor: null, class: null, team: null, conversation: null,
  }, extra || {});
  const read = (item, minutesAfter) => Object.assign({}, item, { read_at: new Date(new Date(item.created_at).getTime() + (minutesAfter || 30) * 60000).toISOString() });
  const msg = (id, minutesAgo, from, body, conv, cls) => n(id, minutesAgo, 'message', `New message from ${from.name}`, body,
    { entity_type: 'conversation', entity_id: conv.id, actor: from, conversation: conv, class: cls || null, team: conv.kind === 'team' ? TRAILHEAD : null });

  /* One of every kind (brief §8, and the two types the checkout adds), read and unread, newest first. */
  const ALL_KINDS = [
    msg('n-m1', 4, RAVI, 'Pushed the fix for the login redirect. Can someone review PR #48 before standup?', TEAM_CHAT, C115A),
    msg('n-m2', 22, ASHTON, 'Sprint review moved to Thursday at 3 PM, same Zoom room.', TEAM_CHAT, C115A),
    msg('n-m3', 47, RAVI, 'Anyone around to pair on the map tiles this afternoon?', TEAM_CHAT, C115A),
    msg('n-dm', 70, JORDAN, 'Are you coming to office hours tomorrow? I can bring the test plan.', DM_JORDAN, null),
    n('n-mention', 100, 'mention', 'Ashton Liu mentioned you on GT-42', 'Trailhead: @Maya can you take the burnup chart before Friday?',
      { entity_type: 'scrum_task', entity_id: 'task-42', actor: ASHTON, class: C115A, team: TRAILHEAD }),
    n('n-join', 150, 'join_request', 'New join request', 'Sam Okafor requested to join Trailhead. "I have built two React apps and can help with the map."',
      { entity_type: 'project', entity_id: TRAILHEAD.id, actor: SAM, class: C115A, team: TRAILHEAD }),
    n('n-doc', 3 * H, 'document_finalized', 'Document finalized', 'Night Owls finalized its Sprint 2 report',
      { entity_type: 'document', entity_id: 'doc-sprint2-nightowls', actor: DIEGO, class: C115A, team: NIGHT_OWLS }),
    n('n-late', 5 * H, 'late_window_opened', 'Late submissions open for TSR 3', 'You can submit until Nov 21, 11:59 PM (PST)',
      { entity_type: 'class', entity_id: C115A.id, class: C115A }),
    read(n('n-created', 7 * H, 'project_created', 'New student project', 'Priya Nair created project "Campus Eats".',
      { entity_type: 'project', entity_id: CAMPUS_EATS.id, actor: PRIYA_N, class: C115A, team: CAMPUS_EATS }), 40),
    n('n-unreviewed', 9 * H, 'join_request_unreviewed', 'Join request needs your review', 'Lena Ortiz requested to join Pixel Pushers, which has no product owner or admin to review it.',
      { entity_type: 'project', entity_id: PIXEL.id, actor: LENA_O, class: C115B, team: PIXEL }),
    n('n-roster', 26 * H, 'upload_roster', 'Upload your class roster', 'Upload the roster for CSE 115C so students can be invited to the class.',
      { entity_type: 'class', entity_id: C115C.id, class: C115C }),
    read(n('n-bounce', 2 * D + 3 * H, 'email_undeliverable', 'An email couldn’t be delivered', 'Your invite to alex.m@ucsc.edu couldn’t be delivered (the mailbox is full).',
      { entity_type: 'class', entity_id: C115C.id, class: C115C }), 90),
    read(n('n-removed', 3 * D + 5 * H, 'member_removed', 'Team member removed', 'Diego Ramos has dropped the course and was removed from "Trailhead".',
      { entity_type: 'project', entity_id: TRAILHEAD.id, actor: DIEGO, class: C115A, team: TRAILHEAD }), 120),
    read(n('n-rejected', 4 * D + 2 * H, 'join_rejected', 'Join request denied', 'Your request to join "Bike Share Map" was denied.',
      { entity_type: 'project', entity_id: BIKES.id, class: C115A, team: BIKES }), 300),
    n('n-profile', 6 * D, 'complete_profile', 'Complete your profile', 'Please add your GitHub and LinkedIn in Settings to finish setting up your account.',
      { entity_type: 'profile', entity_id: 'u-maya' }),
  ];

  /* Older and read: what All adds over Unread (the last 30 days), and one item 31 days old that no view shows. */
  const HISTORY = [
    read(msg('n-h1', 8 * D, ASHTON, 'Uploaded the wireframes to the drive. Comments welcome.', TEAM_CHAT, C115A), 15),
    read(msg('n-h2', 8 * D + 40, RAVI, 'Looks great. I will start on the API routes tonight.', TEAM_CHAT, C115A), 10),
    read(n('n-h3', 12 * D, 'mention', 'Lena Park mentioned you on GT-31', 'Trailhead: @Maya the acceptance criteria are missing on this one.',
      { entity_type: 'scrum_story', entity_id: 'story-31', actor: person('u-lena', 'Lena Park'), class: C115A, team: TRAILHEAD }), 60),
    read(msg('n-h4', 17 * D, person('u-prof', 'Priya Raman'), 'Reminder: Sprint 1 reports are due Friday at 11:59 PM.', CLASS_CHAT, C115A), 200),
    read(n('n-h5', 23 * D, 'join_request', 'New join request', 'Ravi Patel requested to join Trailhead.',
      { entity_type: 'project', entity_id: TRAILHEAD.id, actor: RAVI, class: C115A, team: TRAILHEAD }), 30),
    read(n('n-h6', 31 * D, 'message', 'New message from Ashton Liu', 'Hello team!', { entity_type: 'conversation', entity_id: 'conv-trailhead', actor: ASHTON, conversation: TEAM_CHAT, class: C115A, team: TRAILHEAD }), 5),
  ];

  /* Stress: a 60-character class name, a long team name, a 100-character title, a body with a long unbroken URL. */
  const LONG = [
    n('n-long1', 12, 'mention', 'Alexandria Montgomery-Okonkwo mentioned you on GT-1287 in the sprint planning thread for next week',
      'The Extraordinarily Long-Named Accessibility Research Collective: @Maya could you check https://docs.example.edu/teams/accessibility-research-collective/sprint-planning/2026-11-19/notes-and-decisions-final before tomorrow?',
      { entity_type: 'scrum_task', entity_id: 'task-1287', actor: person('u-alex', 'Alexandria Montgomery-Okonkwo'),
        class: { id: 'c-long', name: 'CSE 115A · Introduction to Software Engineering (Section 2)' },
        team: { id: 'p-long', name: 'The Extraordinarily Long-Named Accessibility Research Collective' } }),
    msg('n-long2', 35, person('u-bartholomew', 'Bartholomew Featherstonehaugh'), 'Heads-up: I renamed the branch to feature/very-long-branch-name-for-the-accessibility-audit-and-keyboard-navigation-fixes so CI picks it up.', DM_JORDAN, null),
  ];

  /* Per viewer, for the screens: what each role is sent today. */
  const BY_ROLE = {
    student: ['n-m1', 'n-m2', 'n-m3', 'n-dm', 'n-mention', 'n-join', 'n-late', 'n-removed', 'n-rejected', 'n-profile', 'n-h1', 'n-h2', 'n-h3', 'n-h4', 'n-h5', 'n-h6'],
    ta: ['n-m1', 'n-m2', 'n-dm', 'n-mention', 'n-doc', 'n-h3', 'n-h4', 'n-h6'],
    instructor: ['n-dm', 'n-doc', 'n-created', 'n-unreviewed', 'n-roster', 'n-bounce', 'n-h4', 'n-h6'],
  };
  const pool = ALL_KINDS.concat(HISTORY, LONG);
  const byId = Object.fromEntries(pool.map((x) => [x.id, x]));
  const forRole = (role) => (BY_ROLE[role] || BY_ROLE.student).map((id) => byId[id]);

  /* A list whose unread count is exactly `count` (0 · 1 · 9 · 12 for the header states): reads the oldest unread first,
     and adds unread messages when the list has fewer than asked for. */
  function withUnread(list, count) {
    const out = list.map((x) => Object.assign({}, x));
    let unread = out.filter((x) => !x.read_at);
    for (let i = 0; unread.length < count; i += 1) {
      const from = i % 2 ? RAVI : ASHTON;
      const dm = { id: `conv-dm-${from.id}`, name: from.name, kind: 'direct' };
      out.push(msg(`n-extra-${i}`, 55 + i * 7, from, ['Merged the date picker fix.', 'Standup notes are in the doc.', 'Board is updated for Sprint 3.'][i % 3], i % 3 ? CLASS_CHAT : dm, i % 3 ? C115A : null));
      unread = out.filter((x) => !x.read_at);
    }
    unread.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    unread.slice(0, Math.max(0, unread.length - count)).forEach((x) => { x.read_at = new Date(new Date(x.created_at).getTime() + 600000).toISOString(); });
    return out;
  }

  window.GT_NOTIFICATIONS = { NOW, ZONE, ALL_KINDS, HISTORY, LONG, BY_ROLE, forRole, withUnread, all: ALL_KINDS.concat(HISTORY) };
})();
