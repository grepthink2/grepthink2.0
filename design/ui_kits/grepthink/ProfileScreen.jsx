/* GrepThink — profile pages (2026-11-19): /app/people/:userId in the app shell, for each viewer of brief §4, with the
   header family on top. Two modes in one file: the shell (demo bar + a framed stage at the chosen width) and ?stage. */
const NS = window.GrepThinkDesignSystem_36e7e3;
const { HeaderActions, NotificationsBell, SearchTrigger, ProfileMenu, ProfilePage } = NS;
const D = window.GT_NOTIFICATIONS;
const P = window.GT_PEOPLE;
const LOGO = '../../assets/grepthink-logo.svg';
const params = new URLSearchParams(location.search);
const I = ({ d, size = 20 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const Burger = () => <I size={22} d={<path d="M4 6h16M4 12h16M4 18h16" />} />;
const VIEWER_ROLE = { student: 'student', ta: 'ta', instructor: 'instructor', self: 'student' };

function profileFor(viewer, person) {
  if (person === 'sparse') return viewer === 'self' ? P.PROFILES.sparseSelf : P.PROFILES.sparse;
  if (person === 'long') return P.PROFILES.long;
  return P.PROFILES[viewer];
}

function AppStage({ viewer, person, data }) {
  const v = P.VIEWERS[viewer] || P.VIEWERS.student;
  const [list, setList] = React.useState(() => D.withUnread(D.forRole(VIEWER_ROLE[viewer] || 'student'), 1));
  const [went, setWent] = React.useState(null);
  const markRead = (e) => setList((l) => l.map((n) => (e.ids.includes(n.id) && !n.read_at ? { ...n, read_at: D.NOW } : n)));
  const nav = (path, e) => { if (e) e.preventDefault(); setWent(`Would open: ${path}`); };
  return (
    <div className="nt-app">
      <aside className="nt-side" aria-label="Sidebar">
        <img className="nt-side__logo" src={LOGO} alt="grepthink" />
        <button type="button" className="nt-class"><span>CSE 115A · Fall 2026</span><span>▾</span></button>
      </aside>
      <div className="nt-main">
        <header className="nt-header">
          <button type="button" className="nt-header__menu" aria-label="Open menu"><Burger /></button>
          <h1 className="nt-header__title">Profile</h1>
          <HeaderActions>
            <NotificationsBell notifications={list} now={D.NOW} timeZone={D.ZONE} onOpen={markRead} onMarkRead={markRead} onMarkAllRead={() => {}} onSettings={() => {}} />
            <SearchTrigger onOpen={() => {}} />
            <ProfileMenu name={v.name} teaching={viewer === 'instructor'} onSettings={() => setWent('Would open: Settings')} onWhatsNew={() => {}} onLogout={() => {}} />
          </HeaderActions>
        </header>
        <main className="nt-content">
          {went && <p className="nt-went" role="status">{went}</p>}
          <ProfilePage profile={profileFor(viewer, person)} status={data} currentClassId={P.CURRENT_CLASS_ID} onNavigate={nav}
            onEditProfile={() => setWent('Would open: Settings (Profile)')} onMessage={() => setWent('Would open: a direct message')}
            onRetry={() => setWent('Would refetch GET /api/profiles/:userId')} onHome={() => setWent('Would open: /app/home')} />
        </main>
      </div>
    </div>
  );
}

function Stage() {
  return <AppStage viewer={params.get('viewer') || 'student'} person={params.get('person') || 'maya'} data={params.get('data') || 'ready'} />;
}

const Group = ({ label, value, options, onChange }) => (
  <span className="nt-demo__group" role="group" aria-label={label}>
    <span className="nt-demo__lbl">{label}</span>
    {options.map(([v, l]) => <button key={v} type="button" className="nt-demo__opt" aria-pressed={String(value) === String(v)} onClick={() => onChange(v)}>{l}</button>)}
  </span>
);

function Shell() {
  const [s, setS] = React.useState({ viewer: 'ta', person: 'maya', data: 'ready', w: 1280 });
  const set = (k) => (v) => setS((prev) => ({ ...prev, [k]: v }));
  const src = `profile.html?stage&viewer=${s.viewer}&person=${s.person}&data=${s.data}`;
  return (
    <div className="nt-shell">
      <iframe key={src + s.w} className="nt-shell__frame" src={src} style={{ width: s.w }} title={`Profile — ${s.viewer} at ${s.w}px`} />
      <div className="nt-demo" role="toolbar" aria-label="Demo controls">
        <Group label="Viewer" value={s.viewer} onChange={set('viewer')} options={[['student', 'Classmate'], ['ta', 'TA'], ['instructor', 'Instructor'], ['self', 'Self']]} />
        <Group label="Person" value={s.person} onChange={set('person')} options={[['maya', 'Maya'], ['sparse', 'Sparse'], ['long', 'Long values']]} />
        <Group label="Data" value={s.data} onChange={set('data')} options={[['ready', 'Ready'], ['loading', 'Loading'], ['hidden', 'Not visible'], ['failed', 'Failed']]} />
        <Group label="Width" value={s.w} onChange={set('w')} options={[[1280, '1280'], [768, '768'], [375, '375']]} />
      </div>
    </div>
  );
}

window.ProfileApp = params.has('stage') ? Stage : Shell;
