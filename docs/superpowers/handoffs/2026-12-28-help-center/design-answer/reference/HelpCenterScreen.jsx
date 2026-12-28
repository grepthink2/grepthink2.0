import React from 'react';
import ReactDOM from 'react-dom';
import { Alert, Avatar, Icon, IconButton, ToastStack, useToasts } from '@gt/kit';
import data from '../../design_handoff_help_center/sample-data.json';
import { HelpCenter } from '../../design_handoff_help_center/components/HelpCenter.jsx';
import { GuideCard } from '../../design_handoff_help_center/components/GuideCard.jsx';
import { Scene } from '../../design_handoff_help_center/components/Scene.jsx';
import { SCENES } from '../../design_handoff_help_center/scenes/index.jsx';

const DEFAULTS = { reader: 'student', guide: 'none', step: '1', theme: 'light', width: 'full', motion: 'full', state: 'ready' };
const params = () => { const out = { ...DEFAULTS }; new URLSearchParams(window.location.search).forEach((v, k) => { out[k] = v; }); return out; };
const roleOf = (reader) => data.readers[reader].role;
const written = (reader) => { const s = data.sets[roleOf(reader)]; return [...s.start_here, ...s.more].filter((id) => data.guides[id].steps); };

/* ───────── the app shell round the page: scaffolding, not a deliverable ───────── */
const NAV = {
  student: [['', [['Home', 'House'], ['Messages', 'MessageSquare']]], ['Classes', [['My Classes', 'BookOpen'], ['Join Class', 'LogIn']]], ['Team', [['My Project', 'Folder'], ['Browse Projects', 'Compass'], ['Create Project', 'FolderPlus']]], ['Coursework', [['Assignments', 'ClipboardList']]]],
  ta: [['', [['Home', 'House'], ['Messages', 'MessageSquare']]], ['Team', [['My Project', 'Folder'], ['Browse Projects', 'Compass']]], ['Class', [['Roster', 'Users'], ['TA Meetings', 'CalendarCheck']]], ['TA Review', [['TSRs', 'ListChecks'], ['Final Reviews', 'ClipboardCheck']]]],
  instructor: [['', [['Home', 'House'], ['Messages', 'MessageSquare']]], ['Classes', [['My Classes', 'BookOpen'], ['Create Class', 'CirclePlus']]], ['Teams', [['Projects', 'FolderKanban'], ['Roster', 'Users']]], ['Coursework', [['Modules', 'Blocks'], ['Final Reviews', 'ClipboardCheck']]]],
};
function Shell({ reader, children }) {
  const who = data.readers[reader];
  const groups = who.class ? NAV[who.role] : NAV[who.role].slice(0, who.role === 'student' ? 2 : 2);
  const item = ([label, icon]) => <a key={label} href="#" onClick={(e) => e.preventDefault()} className={`hc-shell__item${label === 'Help Center' ? ' hc-shell__item--here' : ''}`} aria-current={label === 'Help Center' ? 'page' : undefined}><Icon name={icon} size={18} aria-hidden="true" />{label}</a>;
  return (
    <div className="hc-shell">
      <aside className="hc-shell__side" aria-label="App navigation">
        <div className="hc-shell__brand">grepthink</div>
        <div className="hc-shell__class"><Icon name="GraduationCap" size={18} aria-hidden="true" />{who.class || 'No class selected'}</div>
        <nav>{groups.map(([title, items]) => <div key={title}>{title ? <span className="hc-shell__group">{title}</span> : null}{items.map(item)}</div>)}
          <div className="hc-shell__end">{[['Settings', 'Settings'], ['Help Center', 'CircleQuestionMark']].map(item)}</div></nav>
      </aside>
      <div className="hc-shell__main">
        <header className="hc-shell__header">
          <span className="hc-shell__menu"><IconButton ariaLabel="Open navigation" tooltip={false}><Icon name="Menu" size={20} aria-hidden="true" /></IconButton></span>
          <h1 className="hc-shell__title">Help Center</h1>
          <IconButton ariaLabel="Search" tooltip={false}><Icon name="Search" size={18} aria-hidden="true" /></IconButton>
          <IconButton ariaLabel="Notifications" tooltip={false}><Icon name="Bell" size={18} aria-hidden="true" /></IconButton>
          <Avatar name="Rhea Castellanos" size="sm" />
        </header>
        <main className="hc-shell__content">
          {who.preview ? <div className="hc-shell__banner"><Alert tone="info">You are viewing this class as a student.</Alert></div> : null}
          {children}
        </main>
      </div>
    </div>
  );
}

function Screen() {
  const p = params();
  const { toasts, push, dismiss } = useToasts();
  const [openId, setOpenId] = React.useState(p.guide === 'none' ? undefined : p.guide);
  const [step, setStep] = React.useState(Number(p.step) - 1);
  const loading = p.state === 'loading';
  // The demo keeps the open guide and its step in the address, as the app's router would.
  React.useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    q.set('guide', openId || 'none'); q.set('step', String(step + 1));
    try { window.history.replaceState(null, '', `?${q}`); } catch { /* a sandboxed frame has no history */ }
    try { window.parent?.postMessage({ hc: { guide: openId || 'none', step: String(step + 1) } }, '*'); } catch { /* alone */ }
  }, [openId, step]);
  const open = (id) => {
    if (!data.guides[id].steps) { push('info', `"${data.guides[id].title}" is a card only in this round.`); return; }
    setStep(0); setOpenId(id);
  };
  return (
    <Shell reader={p.reader}>
      <HelpCenter
        reader={loading ? undefined : data.readers[p.reader]} set={loading ? undefined : data.sets[roleOf(p.reader)]}
        guides={data.guides} scenes={SCENES} contact={data.contact} openId={openId} step={step} still={p.state === 'still'}
        onOpen={open} onStep={setStep} onClose={() => setOpenId(undefined)}
        onGo={(g) => { setOpenId(undefined); push('info', `The app opens ${g.open.label}${g.open.dialog ? ', a dialog' : ''}.`); }}
      />
      <ToastStack toasts={toasts} onDismiss={dismiss} />
    </Shell>
  );
}

/* ───────── the demo bar ───────── */
function Host() {
  const [s, setS] = React.useState(params);
  const [url, setUrl] = React.useState(0);
  const guides = written(s.reader);
  const steps = s.guide !== 'none' && data.guides[s.guide].steps ? data.guides[s.guide].steps.length : 0;
  const set = (patch) => { setS((old) => ({ ...old, ...patch })); setUrl((n) => n + 1); };
  // What is pressed inside the screen shows on the bar, without loading the screen again.
  React.useEffect(() => {
    const on = (e) => { if (e.data?.hc) setS((old) => ({ ...old, ...e.data.hc })); };
    window.addEventListener('message', on); return () => window.removeEventListener('message', on);
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const src = React.useMemo(() => `${window.location.pathname.split('/').pop()}?frame=1&${new URLSearchParams(s)}`, [url]);
  const group = (label, key, options, patch = {}) => (
    <span className="hc-demo__group"><span className="hc-demo__lbl">{label}</span>
      {options.map(([v, text]) => <button key={v} type="button" className="hc-demo__opt" aria-pressed={s[key] === v} onClick={() => set({ ...patch, [key]: v })}>{text}</button>)}</span>
  );
  return (
    <div className="hc-demo">
      <div className="hc-demo__stage"><iframe key={src} title="Help Center" className="hc-demo__frame" src={src} style={{ width: s.width === 'full' ? '100%' : `${s.width}px` }} /></div>
      <div className="hc-demo__bar" role="toolbar" aria-label="Demo controls">
        {group('Reader', 'reader', [['student', 'Student'], ['ta', 'TA'], ['instructor', 'Instructor'], ['no_class_student', 'No class'], ['no_class_can_create', 'No class, can create'], ['preview_as_student', 'Preview as student']], { guide: 'none', step: '1' })}
        {group('Guide', 'guide', [['none', 'Closed'], ...guides.map((id) => [id, data.guides[id].title])], { step: '1', state: 'ready' })}
        {steps ? group('Step', 'step', Array.from({ length: steps }, (_, i) => [String(i + 1), String(i + 1)])) : null}
        {group('Page', 'state', [['ready', 'Ready'], ['loading', 'Loading']], { guide: 'none' })}
        {group('Theme', 'theme', [['light', 'Light'], ['dark', 'Dark']])}
        {group('Width', 'width', [['full', 'Desktop'], ['768', '768'], ['375', '375'], ['320', '320']])}
        {group('Motion', 'motion', [['full', 'Full'], ['reduce', 'Reduced']])}
      </div>
    </div>
  );
}

/* ───────── the gallery: the pieces on their own, and the screen at each state ───────── */
const ON = [
  ['A primary button', 'set-meeting-1'], ['An outline button', 'take-attendance-1'], ['A field', 'create-class-2'],
  ['A table row’s action', 'submit-tsr-1'], ['A sidebar item', 'find-team-1'], ['A slider thumb', 'submit-tsr-2'],
];
const Cell = ({ cap, w, children }) => <figure className="hc-gallery__cell" style={{ width: w }}><figcaption>{cap}</figcaption>{children}</figure>;
const Frame = ({ cap, q, phone, h }) => {
  const { theme } = params(); const w = phone || 1280; const k = phone ? 1 : 0.5; const height = h || (phone ? 720 : 860);
  const src = `help-center.html?frame=1&theme=${theme}&${q}`;
  return <Cell cap={<>{cap} <a href={src} target="_blank" rel="noopener noreferrer">open</a></>} w={w * k}><div className="hc-gallery__view" style={{ height: height * k }}><iframe loading="lazy" title={cap} src={src} width={w} height={height} style={{ transform: `scale(${k})` }} tabIndex={-1} /></div></Cell>;
};
function Gallery() {
  const theme = params().theme;
  const [arrival, setArrival] = React.useState(0);
  const drawn = (id, extra = {}) => { const s = SCENES[id]; return <Scene place={s.place} anchor={s.anchor} still spotlight={s.spotlight} {...extra}>{s.draw()}</Scene>; };
  return (
    <div className="hc-gallery">
      <h1>Help Center: every state</h1>
      <p>Brief §6. The pieces are drawn live from the kit; the screens are <code>help-center.html</code> at that state.</p>
      <p className="hc-gallery__bar">{['light', 'dark'].map((t) => <button key={t} type="button" className="hc-demo__opt" aria-pressed={theme === t} onClick={() => { window.location.search = `?gallery=1&theme=${t}`; }}>{t === 'light' ? 'Light' : 'Dark'}</button>)}</p>

      <h2>The page</h2>
      <div className="hc-gallery__row">{[['Student', 'student'], ['TA', 'ta'], ['Instructor', 'instructor'], ['No class, student account', 'no_class_student'], ['No class, account that can create', 'no_class_can_create'], ['View class as student', 'preview_as_student']].map(([cap, r]) => <Frame key={r} cap={cap} q={`reader=${r}`} />)}<Frame cap="Loading" q="state=loading" /></div>
      <div className="hc-gallery__row"><Frame phone={375} cap="Student, phone" q="reader=student" /><Frame phone={375} cap="Instructor, phone" q="reader=instructor" /><Frame phone={375} cap="Loading, phone" q="state=loading" /></div>

      <h2>The guide card</h2>
      <div className="hc-gallery__row">
        <Cell cap="At rest" w={260}><GuideCard {...data.guides.messages} onOpen={() => {}} /></Cell>
        <Cell cap="Hover (drawn)" w={260}><div className="hc-force-hover"><GuideCard {...data.guides.messages} onOpen={() => {}} /></div></Cell>
        <Cell cap="Focus (drawn)" w={260}><div className="hc-force-focus"><GuideCard {...data.guides.messages} onOpen={() => {}} /></div></Cell>
        <Cell cap="Pressed (drawn): half a pixel down" w={260}><div className="hc-force-press"><GuideCard {...data.guides.messages} onOpen={() => {}} /></div></Cell>
        <Cell cap="A title on two lines" w={190}><GuideCard {...data.guides['read-dashboard']} title="Review a team's TSRs this week" onOpen={() => {}} /></Cell>
        <Cell cap="In the Start here row" w={320}><GuideCard {...data.guides['submit-tsr']} number={3} onOpen={() => {}} /></Cell>
      </div>

      <h2>The player</h2>
      <div className="hc-gallery__row">
        <Frame cap="First step: no Back" q="guide=submit-tsr&step=1&state=still" /><Frame cap="A middle step" q="guide=submit-tsr&step=2&state=still" />
        <Frame cap="Last step, and a conditional one" q="guide=submit-tsr&step=4&state=still" /><Frame cap="Last of two" q="guide=join-class&step=2&state=still" />
        <Frame cap="Contents that are a dialog" q="guide=find-team&step=4&state=still" /><Frame cap="Reduced motion: use Next" q="guide=find-team&step=2&motion=reduce" />
      </div>
      <div className="hc-gallery__row">
        <Frame phone={375} cap="First step, phone" q="guide=submit-tsr&step=1&state=still" /><Frame phone={375} cap="Last step, phone" q="guide=submit-tsr&step=4&state=still" />
        <Frame phone={320} cap="320 wide: a wide table" q="guide=submit-tsr&step=1&state=still" /><Frame phone={320} cap="320 wide: a dialog" q="guide=set-meeting&step=2&reader=ta&state=still" />
      </div>

      <h2>The spotlight</h2>
      <p>On each kind of control, with its tag and without. <button type="button" className="hc-demo__opt" aria-pressed="false" onClick={() => setArrival(arrival + 1)}>Play the arrival</button></p>
      <div className="hc-gallery__row">{ON.map(([cap, id]) => <Cell key={id} cap={cap} w={480}><Scene key={arrival} place={SCENES[id].place} anchor={SCENES[id].anchor} still={!arrival} spotlight={SCENES[id].spotlight}>{SCENES[id].draw()}</Scene></Cell>)}</div>
      <div className="hc-gallery__row">{ON.slice(0, 3).map(([cap, id]) => <Cell key={id} cap={`${cap}, no tag`} w={480}>{drawn(id, { spotlight: { ...SCENES[id].spotlight, tag: undefined } })}</Cell>)}</div>

      <h2>The thirty scenes</h2>
      {Object.entries(data.guides).filter(([, g]) => g.steps).map(([id, g]) => (
        <section key={id}><h3>{g.title}</h3><div className="hc-gallery__row">{g.steps.map((s) => <Cell key={s.scene} cap={s.text.replaceAll('**', '')} w={480}>{drawn(s.scene)}</Cell>)}</div></section>
      ))}
      <h2>The same scenes at 280, the narrowest</h2>
      <div className="hc-gallery__row">{Object.keys(SCENES).map((id) => <Cell key={id} cap={id} w={280}>{drawn(id)}</Cell>)}</div>
    </div>
  );
}

const q = new URLSearchParams(window.location.search);
const root = document.getElementById('hc-root');
const p0 = params();
document.documentElement.dataset.theme = p0.theme;
if (root) ReactDOM.createRoot(root).render(q.has('frame') ? <Screen /> : (q.has('gallery') || root.dataset.page === 'gallery') ? <Gallery /> : <Host />);
