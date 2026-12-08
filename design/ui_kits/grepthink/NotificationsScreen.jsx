/* GrepThink — header notifications (2026-11-19): the app shell with the header family (bell · search · profile) and the
   notifications panel. Two modes in one file: the shell (demo bar + a framed stage at the chosen width) and ?stage (the
   composition itself, so the header's media queries see a real viewport). Opening a row shows where it would go. */
const NS = window.GrepThinkDesignSystem_36e7e3;
const { HeaderActions, NotificationsBell, SearchTrigger, ProfileMenu, NotificationsModel: NM } = NS;
const D = window.GT_NOTIFICATIONS;
const LOGO = '../../assets/grepthink-logo.svg';
const params = new URLSearchParams(location.search);
const PERSONAS = {
  student: { name: 'Maya Chen', title: 'Home', cards: [['Today’s schedule', 'Trailhead standup at 10:00 AM · TA meeting at 4:30 PM.'], ['Your team', 'Trailhead · five members · Sprint 3 of 5.'], ['Assignments', 'TSR 3 late window until Saturday · Sprint 3 report due Friday.']] },
  ta: { name: 'Lena Park', title: 'TA Review', cards: [['Your teams', 'Trailhead · Night Owls · Campus Eats.'], ['To review', 'Two Sprint 2 reports were handed in today.'], ['This week', 'Three TA meetings · attendance for Trailhead is due.']] },
  instructor: { name: 'Priya Raman', title: 'Roster', cards: [['CSE 115C', 'No roster yet: upload one so students can be invited.'], ['Join requests', 'One request in CSE 115B has no Product Owner to review it.'], ['Invites', 'One invite to alex.m@ucsc.edu bounced.']] },
};
const I = ({ d, size = 20 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const Burger = () => <I size={22} d={<path d="M4 6h16M4 12h16M4 18h16" />} />;

function describe(route) {
  if (!route) return 'Nowhere to go';
  if (route.settings) return 'Settings (the modal)';
  const extra = route.state ? ` with ${Object.keys(route.state).join(', ')}` : '';
  const cls = route.classId ? ` (selecting class ${route.classId})` : '';
  return `${route.path}${extra}${cls}`;
}

function AppStage({ role, unread, data, open }) {
  const p = PERSONAS[role] || PERSONAS.student;
  const base = data === 'empty' ? [] : D.forRole(role);
  const [list, setList] = React.useState(() => (unread === 'any' ? base : D.withUnread(base, Number(unread))));
  const [went, setWent] = React.useState(null);
  const status = data === 'loading' ? 'loading' : data === 'failed' ? 'failed' : 'ready';
  const markRead = (e) => setList((l) => l.map((n) => (e.ids.includes(n.id) && !n.read_at ? { ...n, read_at: D.NOW } : n)));
  const markAll = () => setList((l) => l.map((n) => (n.read_at ? n : { ...n, read_at: D.NOW })));
  const openEntry = (e) => { markRead(e); setWent(`Would open: ${describe(e.route)}`); };
  return (
    <div className="nt-app">
      <aside className="nt-side" aria-label="Sidebar">
        <img className="nt-side__logo" src={LOGO} alt="grepthink" />
        <button type="button" className="nt-class"><span>CSE 115A · Fall 2026</span><span>▾</span></button>
      </aside>
      <div className="nt-main">
        <header className="nt-header">
          <button type="button" className="nt-header__menu" aria-label="Open menu"><Burger /></button>
          <h1 className="nt-header__title">{p.title}</h1>
          <HeaderActions>
            <NotificationsBell notifications={list} status={status} now={D.NOW} timeZone={D.ZONE} defaultOpen={open}
              onOpen={openEntry} onMarkRead={markRead} onMarkAllRead={markAll} onRetry={() => setWent('Would refetch GET /api/notifications')}
              onSettings={() => setWent('Would open: Settings → Email')} />
            <SearchTrigger onOpen={() => setWent('Would open: the ⌘K palette')} />
            <ProfileMenu name={p.name} teaching={role === 'instructor'} onSettings={() => setWent('Would open: Settings')} onWhatsNew={() => {}} onLogout={() => {}} />
          </HeaderActions>
        </header>
        <main className="nt-content">
          {went && <p className="nt-went" role="status">{went}</p>}
          <h2 className="nt-content__welcome">Welcome back, {p.name.split(' ')[0]}</h2>
          <div className="nt-content__grid">
            {p.cards.map(([t, body]) => <div key={t} className="nt-card"><h2>{t}</h2><p>{body}</p></div>)}
          </div>
        </main>
      </div>
    </div>
  );
}

function Stage() {
  return <AppStage role={params.get('role') || 'student'} unread={params.get('unread') || '9'} data={params.get('data') || 'ready'} open={params.get('open') === '1'} />;
}

const Group = ({ label, value, options, onChange }) => (
  <span className="nt-demo__group" role="group" aria-label={label}>
    <span className="nt-demo__lbl">{label}</span>
    {options.map(([v, l]) => <button key={v} type="button" className="nt-demo__opt" aria-pressed={String(value) === String(v)} onClick={() => onChange(v)}>{l}</button>)}
  </span>
);

function Shell() {
  const [s, setS] = React.useState({ role: 'student', unread: '9', data: 'ready', w: 1280, open: '1' });
  const set = (k) => (v) => setS((prev) => ({ ...prev, [k]: v }));
  const src = `notifications.html?stage&role=${s.role}&unread=${s.unread}&data=${s.data}&open=${s.open}`;
  return (
    <div className="nt-shell">
      <iframe key={src + s.w} className="nt-shell__frame" src={src} style={{ width: s.w }} title={`Notifications — ${s.role} at ${s.w}px`} />
      <div className="nt-demo" role="toolbar" aria-label="Demo controls">
        <Group label="Role" value={s.role} onChange={set('role')} options={[['student', 'Student'], ['ta', 'TA'], ['instructor', 'Instructor']]} />
        <Group label="Unread" value={s.unread} onChange={set('unread')} options={[['0', '0'], ['1', '1'], ['9', '9'], ['12', '12']]} />
        <Group label="Data" value={s.data} onChange={set('data')} options={[['ready', 'Ready'], ['loading', 'Loading'], ['failed', 'Failed'], ['empty', 'Empty']]} />
        <Group label="Width" value={s.w} onChange={set('w')} options={[[1280, '1280'], [768, '768'], [375, '375']]} />
        <Group label="Panel" value={s.open} onChange={set('open')} options={[['0', 'Closed'], ['1', 'Open']]} />
      </div>
    </div>
  );
}

window.NotificationsApp = params.has('stage') ? Stage : Shell;
