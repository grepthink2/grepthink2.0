import React from 'react';
import ReactDOM from 'react-dom';
import { Alert, Avatar, Badge, Button, Card, ConfirmDialog, Dropdown, Icon, IconButton, Input, SegmentedControl, SwapLabel, ToastStack, useToasts } from '@gt/kit';
import { Editor } from './Editor.jsx';
import { Preview } from './Preview.jsx';
import { Start } from './Start.jsx';
import { ROLES, TEAMS, blankBlock, changesInWords, changesOf, clone, data, firstError, isQuestion, listOf, load, nameOf, plural, publishedFrom, SCORES, studentsRead, touches, withoutScores } from './model.js';

const icon = (name, size = 16) => <Icon name={name} size={size} aria-hidden="true" />;
const C = data.cases;
const CASES = {
  review: { start: null, fresh: 'review_form_default', draft: 'review_form_115b_draft', published: 'review_form_published_with_answers', errors: 'draft_with_errors', blank: 'blank' },
  assignment: { start: null, checkin: 'assignment_sponsor_checkin', blank: 'blank' },
};
const DEFAULTS = { use: 'review', case: 'draft', view: 'edit', viewer: 'review_ta', team: 'p-1', open: '', show: '', theme: 'light', width: 'full' };
const params = () => { const out = { ...DEFAULTS }; new URLSearchParams(window.location.search).forEach((v, k) => { out[k] = v; }); return out; };

function loadCase(p) {
  const c = C[CASES[p.use][p.case]];
  if (!c) return null;
  let blocks = withoutScores(clone(c.form.blocks || C[c.form.blocks_from].form.blocks));
  // The page is on from the start, and empty until there is a note for the team.
  const form = { ...c.form, team_page_on: p.show !== 'off', use: p.use === 'review' ? 'final_review' : 'assignment' };
  let published = null;
  if (c.changes) {
    const gone = c.changes.filter((x) => x.change === 'removed').map((x) => x.block);
    published = publishedFrom(blocks, c.changes);
    blocks = blocks.filter((b) => !gone.includes(b.id));
  }
  if (p.show === 'limit') while (blocks.length < 60) blocks.push({ ...blankBlock('long_answer', blocks[blocks.length - 1], form.use), question: `Question ${blocks.length + 1}` });
  const set = (id, patch) => { blocks = blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)); };
  if (p.show === 'column') { const i = blocks.findIndex((b) => b.id === 'b-sponsor-member'); const n = (id, question, answered_by, more) => ({ ...blankBlock('number', null, form.use), id, question, asked: 'each_member', answered_by, ...more }); blocks.splice(i, 0, n('b-hours', 'Hours with them', ['review_ta'], { min: 0, max: 40, unit: 'h' }), n('b-client', 'Sponsor work', ['review_ta', 'instructor'])); }
  if (p.show === 'near') set('b-testing', { guidelines_md: 'Look for one test per story. '.repeat(67).trim() });
  if (p.show === 'long') set('b-testing', { guidelines_md: 'Look for one test per story. '.repeat(72).trim() });
  if (p.show === 'empty-md') set('b-testing', { guidelines_md: '' });
  if (p.show === 'marks') set('b-testing', { guidelines_md: 'Look for **one test per story**, not *some* tests. The suite is in `tests/`, and the bar is in the [testing guide](https://example.edu/cse115b/testing).' });
  if (p.show === 'nolink') set('b-testing', { guidelines_md: 'The bar is in the [testing guide](example.edu/testing).' });
  if (c.assignment) form.assignment = c.assignment;
  return { form, blocks, published, answers: c.answers_by_block || {} };
}

/* ───────── the app shell round the page: scaffolding ───────── */
const NAV = [['', [['Home', 'House'], ['Messages', 'MessageSquare']]], ['Classes', [['My Classes', 'BookOpen'], ['Create Class', 'CirclePlus']]], ['Teams', [['Projects', 'FolderKanban'], ['Roster', 'Users']]], ['Coursework', [['Modules', 'Blocks'], ['Final Reviews', 'ClipboardCheck']]], ['TAs', [['TA Management', 'UserCog'], ['TA Meetings', 'CalendarCheck']]]];
function Shell({ here, children }) {
  return (
    <div className="fb-shell">
      <aside className="fb-shell__side" aria-label="App navigation">
        <div className="fb-shell__brand">grepthink</div>
        <div className="fb-shell__class">{icon('GraduationCap', 18)}{data.class.name}</div>
        <nav>{NAV.map(([title, items]) => <div key={title}>{title ? <span className="fb-shell__group">{title}</span> : null}{items.map(([label, i]) => <a key={label} href="#" onClick={(e) => e.preventDefault()} className={`fb-shell__item${label === here ? ' fb-shell__item--here' : ''}`} aria-current={label === here ? 'page' : undefined}>{icon(i, 18)}{label}</a>)}</div>)}</nav>
      </aside>
      <div className="fb-shell__main">
        <header className="fb-shell__header">
          <span className="fb-shell__menu"><IconButton ariaLabel="Open navigation" tooltip={false}>{icon('Menu', 20)}</IconButton></span>
          <h1 className="fb-shell__title">{here}</h1>
          <IconButton ariaLabel="Search" tooltip={false}>{icon('Search', 18)}</IconButton>
          <Avatar name={data.instructor.name} size="sm" />
        </header>
        <main className="fb-shell__content">{children}</main>
      </div>
    </div>
  );
}

const STATUS = { draft: ['info', 'Draft', 'Only you can see it.'], published: ['success', 'Published', 'Your staff are using it.'], changed: ['warning', 'Published, with changes', 'Your changes are not published yet.'] };

function Head({ form, setForm, status, saving, view, setView, onPublish, onDiscard, changes }) {
  const [naming, setNaming] = React.useState(false);
  const s = STATUS[status]; const a = form.assignment; const review = form.use === 'final_review';
  const template = Object.values(data.templates).flat().find((t) => t.id === form.started_from);
  return (
    <div className="gt-fb-head">
      <div className="gt-fb-head__name">
        {naming ? <Input label="Form title" hideLabel autoFocus value={form.title} onChange={(e) => setForm({ title: e.target.value })} onBlur={() => setNaming(false)} onKeyDown={(e) => { if (['Enter', 'Escape'].includes(e.key)) { e.preventDefault(); setNaming(false); } }} />
          : <h2>{form.title || 'Untitled form'}<IconButton size="sm" ariaLabel="Rename the form" tooltip="Rename" onClick={() => setNaming(true)}>{icon('Pencil', 14)}</IconButton></h2>}
        <p>{data.class.name} · {data.class.term}{template && template.from !== 'blank' ? ` · Started from ${template.title}` : ''}</p>
      </div>
      <div className="gt-fb-head__bar">
        <div className="gt-fb-head__status">
          <Badge tone={s[0]} size="sm">{s[1]}</Badge>
          <span className="gt-fb-what">{status === 'changed' ? <>{changesInWords(changes)}. </> : status === 'draft' && !review ? 'Students cannot see it. ' : `${s[2]} `}</span>
          <span className="gt-fb-what" role="status"><SwapLabel name={saving}>{{ saving: 'Saving…', saved: 'Saved', idle: 'Saved 2 min ago', failed: 'Not saved' }[saving]}</SwapLabel></span>
        </div>
        <div className="gt-fb-head__acts">
          <SegmentedControl size="sm" ariaLabel="Edit or preview" value={view} onChange={setView} options={[{ value: 'edit', label: 'Edit' }, { value: 'preview', label: 'Preview' }]} />
          {status === 'changed' ? <Button size="sm" variant="outline" onClick={onDiscard}>Discard changes</Button> : null}
          <Button size="sm" disabled={status === 'published'} onClick={onPublish}>{form.use === 'assignment' ? 'Set dates and publish' : status === 'changed' ? 'Publish changes' : 'Publish'}</Button>
        </div>
      </div>
      {!review ? (
        <div className="gt-fb-head__assignment">
          <span>Filled in by <Dropdown compact label="Filled in by" value={form.filled_in_by} onChange={(v) => setForm({ filled_in_by: v })} options={data.filled_in_by} /></span>
          <span>{a ? 'Opens Jan 18, closes Jan 24, no late window.' : 'No dates yet.'} <span className="gt-fb-what">Set in the assignment.</span></span>
        </div>
      ) : null}
    </div>
  );
}

function Screen() {
  const p = params();
  const demo = { evidence: { 'evidence-empty': 'empty', 'evidence-loading': 'loading' }[p.show], menu: p.show === 'menu' ? 'b-code-review' : null, drag: p.show === 'drag', collapsed: p.show === 'folded', link: ['link', 'badlink'].includes(p.show), badLink: p.show === 'badlink', scores: p.show === 'scores', hold: !!p.show, still: !!p.show };
  const first = React.useMemo(() => loadCase(p), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [started, setStarted] = React.useState(!!first);
  const [form, setFormState] = React.useState(first?.form || { use: p.use === 'review' ? 'final_review' : 'assignment', status: 'draft', title: '', team_page_on: true, filled_in_by: 'each_student' });
  const [blocks, setBlocksState] = React.useState(first?.blocks || []);
  const [published, setPublished] = React.useState(first?.published || null);
  const [answers] = React.useState(first?.answers || {});
  const [view, setView] = React.useState(p.view);
  const [viewer, setViewer] = React.useState(p.viewer);
  const [teamId, setTeam] = React.useState(p.team);
  const [openId, setOpenId] = React.useState(p.open || null);
  const [seen, setSeen] = React.useState(() => new Set(p.case === 'errors' ? first.blocks.map((b) => b.id) : ['nolink', 'long'].includes(p.show) ? ['b-testing'] : []));
  const [saving, setSaving] = React.useState({ saving: 'saving', failed: 'failed', saved: 'saved' }[p.show] || 'idle');
  const [ask, setAsk] = React.useState({ publish: 'publish', discard: 'discard' }[p.show] ? { kind: p.show } : p.show === 'remove' ? { kind: 'remove', block: first.blocks.find((b) => b.id === 'b-demo') } : null);
  const [told, setTold] = React.useState(p.case === 'errors' ? 'errors' : null);
  const { toasts, push, dismiss } = useToasts();
  const timer = React.useRef();
  const failing = React.useRef(p.show === 'failed');
  const team = TEAMS.find((t) => t.id === teamId);
  const changes = changesOf(published, blocks, answers);
  const status = form.status === 'draft' ? 'draft' : changes.length ? 'changed' : 'published';

  const touched = () => { if (failing.current) return; setSaving('saving'); clearTimeout(timer.current); timer.current = setTimeout(() => setSaving('saved'), 700); };
  const setBlocks = (next) => { setBlocksState(next); touched(); };
  const setForm = (patch) => { setFormState((f) => ({ ...f, ...patch })); touched(); };
  React.useEffect(() => {
    if (!p.open && !demo.drag && !demo.menu && !p.at) return;
    setTimeout(() => { const at = document.querySelector(demo.drag ? '[data-block-id="b-contrib-member"]' : `[data-block-id="${p.open || demo.menu || p.at}"]`) || document.querySelector(`[data-opens="${p.at}"]`); (at?.closest('.gt-fb-row--table') || at)?.scrollIntoView({ block: p.open && !demo.menu ? 'start' : 'center' }); }, 60);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const wrong = blocks.filter((b) => firstError(b));
  const goTo = (b) => { setView('edit'); setOpenId(b.id); setTimeout(() => { const el = document.querySelector(`[data-block-id="${b.id}"]`); el?.scrollIntoView({ block: 'center' }); el?.querySelector('[aria-invalid="true"], input, textarea')?.focus({ preventScroll: true }); }, 80); };
  const publish = () => {
    setSeen(new Set(blocks.map((b) => b.id)));
    if (!blocks.some(isQuestion)) { setTold('none'); return; }
    if (wrong.length) { setTold('errors'); goTo(wrong[0]); return; }
    setTold(null); setOpenId(null);
    if (form.use === 'assignment') { push('info', 'The app goes to the assignment, where its dates, its late window and Publish are.'); return; }
    setAsk({ kind: 'publish' });
  };
  const roles = ROLES.filter((r) => load([...SCORES, ...blocks], team).find((l) => l.role === r).questions);
  const readers = { review_ta: 'the Review TA', meeting_ta: 'the Meeting TA', instructor: 'you' };
  const review = form.use === 'final_review';

  if (!started) return <Shell here={review ? 'Final Reviews' : 'Modules'}><Start use={form.use} paste={['paste', 'pasted'].includes(p.show)} filled={p.show === 'pasted'} onPick={(t, b) => { setFormState((f) => ({ ...f, title: t.from === 'blank' ? 'Untitled form' : t.title, started_from: t.id })); setBlocksState(b); setStarted(true); window.scrollTo(0, 0); }} /></Shell>;
  return (
    <Shell here={review ? 'Final Reviews' : 'Modules'}>
      <div className="gt-fb">
        <Head form={form} setForm={setForm} status={status} saving={saving} view={view} setView={(v) => { setOpenId(null); setView(v); }} onPublish={publish} onDiscard={() => setAsk({ kind: 'discard' })} changes={changes} />
        <Alert open={saving === 'failed'} tone="error" title="Your last changes are not saved" actions={<Button size="sm" variant="outline" onClick={() => { failing.current = false; touched(); }}>Try again</Button>}>The server said: “Could not reach the database.” Nothing you typed is lost: it stays on this page.</Alert>
        <Alert open={told === 'errors' && wrong.length > 0} tone="error" title={`${plural(wrong.length, 'block')} to fix before publishing`} actions={<Button size="sm" variant="outline" onClick={() => wrong[0] && goTo(wrong[0])}>Go to the first</Button>}>{listOf(wrong.map((b) => `“${nameOf(b)}”`))}.</Alert>
        <Alert open={told === 'none' && !blocks.some(isQuestion)} tone="error" title="Add at least one question before publishing">There is nothing to answer in this form yet.</Alert>
        {view === 'preview'
          ? <Preview form={form} blocks={blocks} team={team} setTeam={setTeam} viewer={viewer} setViewer={setViewer} onTeamPage={(v) => setForm({ team_page_on: v })} demo={demo} />
          : <Editor form={form} blocks={blocks} setBlocks={setBlocks} team={team} setTeam={setTeam} published={published} changes={changes} answers={answers} openId={openId} setOpenId={setOpenId} seen={seen} setSeen={setSeen} push={push}
              onTeamPage={(v) => setForm({ team_page_on: v })} onSeeStudents={() => { setViewer('student'); setView('preview'); window.scrollTo(0, 0); }} onRemoveAnswered={(block) => setAsk({ kind: 'remove', block })} demo={demo} />}
      </div>
      <ConfirmDialog
        open={ask?.kind === 'publish'} title={status === 'changed' ? 'Publish your changes?' : `Publish “${form.title}”?`} confirmLabel="Publish" onCancel={() => setAsk(null)}
        onConfirm={() => { setPublished(clone(blocks)); setFormState((f) => ({ ...f, status: 'published' })); setAsk(null); push('success', status === 'changed' ? 'Your changes are published' : 'Published'); }}
        message={(
          <span className="gt-fb-tell">
            {status === 'changed' ? <><span>{changesInWords(changes)}. The {plural(form.answers.teams_answered, 'team')} already reviewed keep every answer.</span><span className="gt-fb-tell__list">{changes.map((c) => <span key={c.id}><strong>{c.name}</strong> {{ added: 'is new', reworded: `was “${c.was && nameOf(c.was)}”`, removed: 'is removed', edited: 'has new text or settings' }[c.change] || 'changed'}{c.teams && c.change === 'removed' ? `. ${plural(c.teams, 'team')} answered it` : touches(c) ? `. ${plural(c.teams, 'team')} answered ${c.line}` : ''}.</span>)}</span></>
              : review ? <><span>From now on {listOf(roles.map((r) => readers[r]))} fill it in, on the review page of each of the {data.class.teams} teams.</span><span>{form.team_page_on ? `${studentsRead(blocks).length ? `Students can read “How you’ll be reviewed” at once: ${plural(studentsRead(blocks).length, 'question')}, with your notes.` : 'Students see nothing yet: no question has a note for the team.'}` : '“Show to students” is off: they see nothing of it.'}</span></>
                : null}
          </span>
        )}
      />
      <ConfirmDialog open={ask?.kind === 'discard'} destructive title="Discard your changes?" confirmLabel="Discard" message={`The form goes back to what is published. ${changesInWords(changes)}: all of it is dropped.`} onCancel={() => setAsk(null)} onConfirm={() => { setOpenId(null); setBlocksState(clone(published)); setAsk(null); push('neutral', 'Back to the published form'); }} />
      <ConfirmDialog open={ask?.kind === 'remove'} destructive title={ask?.block ? `Remove “${nameOf(ask.block)}”?` : ''} confirmLabel="Remove" message={ask?.block ? `${plural(answers[ask.block.id] || 0, 'team')} answered it. Their answers are kept, and are read as from an earlier version. Teams reviewed after you publish are not asked it.` : ''} onCancel={() => setAsk(null)} onConfirm={() => { const { id } = ask.block; setOpenId(null); setBlocks((bs) => bs.filter((b) => b.id !== id)); setAsk(null); }} />
      <ToastStack toasts={toasts} onDismiss={dismiss} />
    </Shell>
  );
}

/* ───────── the demo bar ───────── */
function Host() {
  const [s, setS] = React.useState(params);
  const src = `form-builder.html?frame=1&${new URLSearchParams(s)}`;
  const set = (patch) => setS((o) => ({ ...o, ...patch }));
  const group = (label, key, options, patch = {}) => (
    <span className="fb-demo__group"><span className="fb-demo__lbl">{label}</span>
      {options.map(([v, text]) => <button key={v} type="button" className="fb-demo__opt" aria-pressed={s[key] === v} onClick={() => set({ show: '', open: '', ...patch, [key]: v })}>{text}</button>)}</span>
  );
  const cases = s.use === 'review' ? [['start', 'Choose a start'], ['fresh', 'Today’s form'], ['draft', '115B draft'], ['published', 'Published, edited'], ['errors', 'Errors'], ['blank', 'Blank']] : [['start', 'Choose a start'], ['checkin', 'Sponsor check-in'], ['blank', 'Blank']];
  return (
    <div className="fb-demo">
      <div className="fb-demo__stage"><iframe key={src} title="Form builder" className="fb-demo__frame" src={src} style={{ width: s.width === 'full' ? '100%' : `${s.width}px` }} /></div>
      <div className="fb-demo__bar" role="toolbar" aria-label="Demo controls">
        {group('Use', 'use', [['review', 'Final review form'], ['assignment', 'Assignment']], { case: s.use === 'review' ? 'checkin' : 'draft', view: 'edit' })}
        {group('Case', 'case', cases, { view: 'edit' })}
        {s.case !== 'start' ? group('View', 'view', [['edit', 'Editor'], ['preview', 'Preview']]) : null}
        {s.view === 'preview' && s.use === 'review' ? group('Seen as', 'viewer', [['review_ta', 'Review TA'], ['meeting_ta', 'Meeting TA'], ['instructor', 'Instructor'], ['student', 'Student']]) : null}
        {group('Theme', 'theme', [['light', 'Light'], ['dark', 'Dark']])}
        {group('Width', 'width', [['full', 'Desktop'], ['768', '768'], ['390', '390']])}
      </div>
    </div>
  );
}

/* ───────── the gallery: brief §7, state by state ───────── */
const G = [
  ['Start', [['A review form', 'case=start'], ['An assignment', 'use=assignment&case=start'], ['An outline, pasted', 'case=start&show=pasted'], ['Phone', 'case=start', 390]]],
  ['The editor at rest', [['The 115B draft, nine Sections', ''], ['Dark', 'theme=dark'], ['Today’s form', 'case=fresh'], ['An empty form', 'case=blank'], ['Phone', '', 390], ['Phone, dark', 'theme=dark', 390]]],
  ['A block open, each kind', [['Section', 'open=s-sponsor'], ['Short answer', 'open=b-sponsor-member'], ['Long answer', 'open=b-testing'], ['Number', 'open=b-sponsor-satisfaction'], ['Choice', 'open=b-sponsor-criteria'], ['Text', 'open=t-sponsor'], ['From GrepThink', 'open=e-burnup'], ['Dark', 'open=b-testing&theme=dark'], ['Phone', 'open=b-sponsor-criteria', 390], ['Phone, dark', 'open=b-testing&theme=dark', 390]]],
  ['Adding and moving', [['The kinds, between two blocks', 'show=menu'], ['A block lifted, over another Section', 'show=drag'], ['Sections folded', 'show=folded'], ['60 blocks', 'show=limit&open=b-comments'], ['Adding, phone', 'show=menu', 390]]],
  ['Saving', [['Saving', 'show=saving'], ['Saved', 'show=saved'], ['A failed save', 'show=failed']]],
  ['The Markdown field', [['Empty', 'show=empty-md&open=b-testing'], ['All four marks', 'show=marks&open=b-testing'], ['The link popover', 'show=link&open=b-testing'], ['A bad address', 'show=badlink&open=b-testing'], ['A bad link, typed by hand', 'show=nolink&open=b-testing'], ['Near the limit', 'show=near&open=b-testing'], ['Past the limit', 'show=long&open=b-testing']]],
  ['Numbers, side by side', [['The scores, folded', 'case=fresh'], ['The scores, unfolded: to look at only', 'case=fresh&show=scores'], ['His own Numbers', 'show=column&at=b-hours'], ['A column open', 'show=column&open=b-hours'], ['A column of two people, open', 'show=column&open=b-client'], ['Phone', 'show=column&open=b-hours', 390], ['The scores, phone', 'case=fresh&show=scores', 390]]],
  ['From GrepThink', [['Nothing yet', 'show=evidence-empty&open=e-burnup'], ['Loading', 'show=evidence-loading&open=e-burnup'], ['All that the class holds, to a Review TA', 'view=preview'], ['A team with nothing yet', 'view=preview&team=p-3']]],
  ['Errors', [['Publish pressed on four errors', 'case=errors'], ['No text', 'case=errors&open=x-empty'], ['The range', 'case=errors&open=x-range'], ['One option', 'case=errors&open=x-one'], ['Two the same', 'case=errors&open=x-same']]],
  ['Preview', [['Review TA', 'view=preview'], ['Meeting TA', 'view=preview&viewer=meeting_ta'], ['Instructor', 'view=preview&viewer=instructor'], ['Student: How you’ll be reviewed', 'view=preview&viewer=student'], ['Student, dark', 'view=preview&viewer=student&theme=dark'], ['Student, no notes yet', 'case=fresh&view=preview&viewer=student'], ['Student, switched off', 'view=preview&viewer=student&show=off'], ['Switched off, in the editor', 'show=off'], ['Phone', 'view=preview&viewer=student', 390]]],
  ['Publishing', [['The first time', 'show=publish'], ['Published, with changes', 'case=published'], ['The changes, before publishing again', 'case=published&show=publish'], ['An edit that touches answers', 'case=published&open=b-sponsor-criteria'], ['A changed range', 'case=published&open=b-sponsor-satisfaction'], ['Removing a question with answers', 'case=published&show=remove'], ['Discard changes', 'case=published&show=discard']]],
  ['The assignment', [['At rest', 'use=assignment&case=checkin'], ['A block open', 'use=assignment&case=checkin&open=c-hours'], ['Preview', 'use=assignment&case=checkin&view=preview'], ['Dark', 'use=assignment&case=checkin&theme=dark&open=c-clarity'], ['Phone', 'use=assignment&case=checkin', 390]]],
];
function Frame({ cap, q, phone, theme }) {
  const w = phone || 1280; const k = phone ? 0.8 : 0.5; const h = phone ? 800 : 860;
  const src = `form-builder.html?frame=1&theme=${theme}&${q}`;
  return <figure className="fb-gallery__cell" style={{ width: w * k }}><figcaption>{cap} <a href={src} target="_blank" rel="noopener noreferrer">open</a></figcaption><div className="fb-gallery__view" style={{ height: h * k }}><iframe loading="lazy" title={cap} src={src} width={w} height={h} style={{ transform: `scale(${k})` }} tabIndex={-1} /></div></figure>;
}
function Rejected() {
  const b = C.review_form_115b_draft.form.blocks.find((x) => x.id === 'b-demo');
  return (
    <div className="fb-rejected" inert="">
      <div><Card bordered title="Demo walkthrough" titleAs="h4" selected subtitle="Long answer"><p style={{ margin: 0 }}>{b.placeholder}</p></Card><Card bordered title="Code review" titleAs="h4" subtitle="Long answer" /><Card bordered title="Testing & CI/CD" titleAs="h4" subtitle="Long answer" /></div>
      <Card bordered title="Settings" titleAs="h4"><div className="fb-rejected__panel">{['Question', 'Guidelines', 'For the team', 'Placeholder'].map((l) => <Input key={l} label={l} value={l === 'Question' ? b.question : ''} onChange={() => {}} />)}</div></Card>
    </div>
  );
}
function Gallery() {
  const { theme } = params();
  return (
    <div className="fb-gallery">
      <h1>Form builder: every state</h1>
      <p>Brief §7. Each frame is <code>form-builder.html</code> at that state: open one to use it.</p>
      <p className="fb-gallery__bar">{['light', 'dark'].map((t) => <button key={t} type="button" className="fb-demo__opt" aria-pressed={theme === t} onClick={() => { window.location.search = `?theme=${t}`; }}>{t === 'light' ? 'Light' : 'Dark'}</button>)}</p>
      {G.map(([title, frames]) => <section key={title}><h2>{title}</h2><div className="fb-gallery__row">{frames.map(([cap, q, phone]) => <Frame key={cap} cap={cap} q={q} phone={phone} theme={theme} />)}</div></section>)}
      <section><h2>The shape we did not take</h2><p>A panel at the side. The question is written in one place and read in another, the guidelines get a column 280px wide, and on a phone the form is gone while you edit it.</p><Rejected /></section>
    </div>
  );
}

const q = new URLSearchParams(window.location.search);
const root = document.getElementById('fb-root');
document.documentElement.dataset.theme = params().theme;
if (root) ReactDOM.createRoot(root).render(q.has('frame') ? <Screen /> : root.dataset.page === 'gallery' ? <Gallery /> : <Host />);
