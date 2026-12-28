// The form as data: one flat, ordered list of blocks (brief §12), and what the editor works out from it.
import data from '../../../uploads/2026-12-28-form-builder/sample-data.json';

export { data };
export const KIND = Object.fromEntries(data.block_kinds.map((k) => [k.kind, k]));
export const KIND_ICON = { section: 'List', short_answer: 'Minus', long_answer: 'Menu', number: 'Hash', choice: 'ListChecks', text: 'MessageSquareText', evidence: 'Database' };
export const ROLE = Object.fromEntries(data.answered_by.map((r) => [r.value, r.label]));
export const ROLES = Object.keys(ROLE);
export const SOURCES = data.evidence_sources;
export const SOURCE_ICON = { sprint_report: 'FileText', release_summary: 'FileText', test_report: 'ClipboardCheck', burnup: 'TrendingUp', attendance: 'CalendarCheck', repositories: 'FolderGit2' };
export const MAX = data.limits.blocks_max;

const tide = data.preview_team;
// The sample gives the other two teams a size and no names. These are invented here, for the preview's team switch.
export const TEAMS = [
  { id: tide.project.id, name: tide.project.name, members: tide.members, evidence: 'with_data' },
  { id: 'p-2', name: 'Driftwood', evidence: 'with_data', members: ['Amara Lindholm', 'Kenji Duarte', 'Sofia Brandt', 'Omar Haddad', 'Lucy Tran'].map((name, i) => ({ user_id: `d-${i}`, name })) },
  { id: 'p-3', name: 'Low Tide', evidence: 'empty', members: ['Priyanka Shah', 'Ben Ostrowski', 'Carmen Vidal'].map((name, i) => ({ user_id: `l-${i}`, name })) },
];

// The five scores are the same in every class for now: the builder shows them, and edits only what is under them.
const atScores = (b) => b.id === 's-scores';
const scoresIn = (blocks) => { const i = blocks.findIndex(atScores); if (i < 0) return []; const end = blocks.findIndex((b, j) => j > i && b.kind === 'section'); return blocks.slice(i, end < 0 ? undefined : end); };
export const SCORES = scoresIn(data.cases.review_form_default.form.blocks);
export const withoutScores = (blocks) => { const out = scoresIn(blocks); return blocks.filter((b) => !out.includes(b)); };

export const isQuestion = (b) => !['section', 'text', 'evidence'].includes(b.kind);
export const clone = (x) => JSON.parse(JSON.stringify(x));
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const listOf = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

let serial = 0;
export const newId = () => { serial += 1; return `n-${serial}`; };

export function blankBlock(kind, like, use) {
  if (kind === 'section') return { id: newId(), kind, title: '', intro_md: '' };
  if (kind === 'text') return { id: newId(), kind, body_md: '' };
  if (kind === 'evidence') return { id: newId(), kind, source: 'sprint_report' };
  const b = { id: newId(), kind, question: '', guidelines_md: '', team_note_md: '', placeholder: '', required: false, asked: 'once' };
  // A new question starts like the one above it: the same people, asked the same way.
  if (use === 'final_review') b.answered_by = like?.answered_by ? [...like.answered_by] : ['review_ta'];
  return withKind(b, kind, like?.kind === kind ? like : undefined);
}
/** Gives a block what its kind needs. What the old kind had stays on the block, so choosing it again brings it back. */
export function withKind(b, kind, like) {
  const next = { ...b, kind };
  if (kind === 'number' && next.min === undefined) Object.assign(next, { min: like?.min ?? 1, max: like?.max ?? 5, step: like?.step ?? 1, unit: like?.unit ?? '' });
  if (kind === 'choice' && !next.options) Object.assign(next, { multiple: false, options: [{ id: newId(), label: '' }, { id: newId(), label: '' }] });
  return next;
}

/** [{ section, items }]: a Section owns every block after it, up to the next one. Blocks before the first have none. */
export function groups(blocks) {
  const out = [];
  blocks.forEach((b) => {
    if (b.kind === 'section') out.push({ section: b, items: [] });
    else { if (!out.length) out.push({ section: null, items: [] }); out[out.length - 1].items.push(b); }
  });
  return out;
}
const flat = (gs) => gs.flatMap((g) => (g.section ? [g.section, ...g.items] : g.items));
export const ownerOf = (blocks, id) => groups(blocks).find((g) => g.section?.id === id || g.items.some((b) => b.id === id));

/** Neighbours asked for each team member, with a small answer, stand side by side as one table. */
export const isColumn = (b) => b.asked === 'each_member' && ['number', 'short_answer'].includes(b.kind);
export function runs(items) {
  const out = [];
  items.forEach((b) => {
    const last = out[out.length - 1];
    if (isColumn(b) && last?.columns) last.columns.push(b);
    else out.push(isColumn(b) ? { columns: [b] } : { block: b });
  });
  return out.map((r) => (r.columns?.length === 1 ? { block: r.columns[0] } : r));
}

export function canMove(blocks, id, dir) {
  const b = blocks.find((x) => x.id === id);
  if (b.kind === 'section') {
    const gs = groups(blocks); const i = gs.findIndex((g) => g.section?.id === id); const to = gs[i + (dir === 'up' ? -1 : 1)];
    return !!to?.section;
  }
  const i = blocks.indexOf(b) + (dir === 'up' ? -1 : 1);
  return i >= 0 && i < blocks.length;
}
/** One place up or down. Past a heading, a block joins the neighbouring Section; a Section takes its blocks along. */
export function move(blocks, id, dir) {
  if (!canMove(blocks, id, dir)) return blocks;
  const step = dir === 'up' ? -1 : 1;
  if (blocks.find((x) => x.id === id).kind === 'section') {
    const gs = groups(blocks); const i = gs.findIndex((g) => g.section?.id === id);
    [gs[i], gs[i + step]] = [gs[i + step], gs[i]];
    return flat(gs);
  }
  const next = [...blocks]; const i = next.findIndex((x) => x.id === id);
  [next[i], next[i + step]] = [next[i + step], next[i]];
  return next;
}
/** Puts a dragged block (or a Section with its blocks) before the block `before`, or at the end. */
export function dropAt(blocks, id, before) {
  if (id === before) return blocks;
  const b = blocks.find((x) => x.id === id);
  const carried = b.kind === 'section' ? flat([ownerOf(blocks, id)]) : [b];
  if (carried.some((x) => x.id === before)) return blocks;
  const rest = blocks.filter((x) => !carried.includes(x));
  const at = before ? rest.findIndex((x) => x.id === before) : rest.length;
  return [...rest.slice(0, at), ...carried, ...rest.slice(at)];
}

export const nameOf = (b) => {
  if (b.kind === 'section') return b.title || 'Untitled section';
  if (b.kind === 'text') return 'Text';
  if (b.kind === 'evidence') return SOURCES[b.source].label;
  return b.question || 'Untitled question';
};
export function whereabouts(blocks, id) {
  const b = blocks.find((x) => x.id === id);
  if (b.kind === 'section') { const s = blocks.filter((x) => x.kind === 'section'); return `${nameOf(b)}, section ${s.indexOf(b) + 1} of ${s.length}`; }
  const g = ownerOf(blocks, id);
  return `${nameOf(b)}, ${g.items.indexOf(b) + 1} of ${g.items.length} in ${g.section ? nameOf(g.section) : 'the opening'}`;
}

export const fmt = (n, step) => (step === 0.1 ? Number(n).toFixed(1) : String(n));
export const range = (b) => `${fmt(b.min, b.step)} to ${fmt(b.max, b.step)}${b.unit ? ` ${b.unit}` : ''}`;
/** The one quiet line a block at rest has: what it is, how often, who answers. */
export function summary(b, use) {
  if (b.kind === 'text') return 'Text · nothing to answer';
  if (b.kind === 'evidence') return 'From GrepThink · nothing to answer';
  const kind = b.kind === 'number' ? `Number, ${range(b)}` : b.kind === 'choice' ? `Choice, ${b.multiple ? 'several' : 'one'}` : KIND[b.kind].label;
  return [kind, b.asked === 'once' ? 'Once' : 'For each team member', use === 'final_review' && b.answered_by.map((r) => ROLE[r]).join(', '), b.required && 'Required'].filter(Boolean).join(' · ');
}

/* ───────── errors (brief §8) ───────── */
export const badLink = (md = '') => [...md.matchAll(/\[[^\]]*\]\(([^)]*)\)/g)].some((m) => !/^https?:\/\//i.test(m[1].trim()));
export const LINK_ERROR = 'Links start with http:// or https://';
export function optionErrors(options) {
  const seen = options.map((o) => o.label.trim().toLowerCase());
  const same = seen.findIndex((l, i) => l && seen.indexOf(l) !== i);
  if (options.filter((o) => o.label.trim()).length < 2) return { message: 'Add at least two options' };
  return same >= 0 ? { message: 'Two options are the same', at: options[same].id } : null;
}
export function errorsOf(b) {
  const e = {};
  if (b.kind === 'section' && !b.title.trim()) e.title = 'Write the section’s title';
  if (b.kind === 'text' && !b.body_md.trim()) e.body_md = 'Write the text';
  if (isQuestion(b)) {
    if (!b.question.trim()) e.question = 'Write the question';
    if (b.question.length > data.limits.question_max) e.question = `Keep the question under ${data.limits.question_max} characters`;
    if (b.kind === 'number' && !(Number(b.min) < Number(b.max))) e.range = 'The lowest value must be below the highest';
    if (b.kind === 'choice') { const o = optionErrors(b.options); if (o) e.options = o.message; }
  }
  ['guidelines_md', 'team_note_md', 'intro_md', 'body_md'].forEach((k) => {
    if (badLink(b[k])) e[k] = LINK_ERROR;
    else if ((b[k] || '').length > data.limits.markdown_max) e[k] = `Keep it under ${data.limits.markdown_max.toLocaleString('en-US')} characters`;
  });
  return e;
}
export const firstError = (b) => Object.values(errorsOf(b))[0];

/* ───────── what an edit does to a published form ───────── */
export function publishedFrom(blocks, changes) {
  let out = clone(blocks);
  changes.forEach((c) => {
    const b = out.find((x) => x.id === c.block);
    if (c.change === 'added') out = out.filter((x) => x.id !== c.block);
    if (c.change === 'reworded') b.question = c.was;
    if (c.change === 'range') Object.assign(b, c.was);
    if (c.change === 'options') b.options = c.was.map((label) => b.options.find((o) => o.label === label) || { id: newId(), label });
  });
  return out;
}
const labels = (b) => b.options.map((o) => o.label).join(', ');
/** Everything that differs, one entry per block, in the draft's order. `touches` is true when answers were given to it. */
export function changesOf(published, draft, answers = {}) {
  if (!published) return [];
  const out = [];
  const add = (b, change, was, line) => out.push({ id: b.id, name: nameOf(b), change, was, line, teams: answers[b.id] || 0 });
  draft.forEach((b) => {
    const p = published.find((x) => x.id === b.id);
    if (!p) { add(b, 'added'); return; }
    if (p.kind !== b.kind) { add(b, 'kind', p, `when it was a ${KIND[p.kind].label}`); return; }
    if (b.kind === 'number' && ['min', 'max', 'step'].some((k) => Number(p[k]) !== Number(b[k]))) { add(b, 'range', p, `when it was ${range(p)}`); return; }
    if (b.kind === 'choice' && labels(p) !== labels(b)) { add(b, 'options', p, `when the options were ${labels(p)}`); return; }
    if (b.kind === 'choice' && p.multiple !== b.multiple) { add(b, 'options', p, `when they could pick ${p.multiple ? 'several' : 'one'}`); return; }
    if (isQuestion(b) && p.asked !== b.asked) { add(b, 'asked', p, `when it was asked ${p.asked === 'once' ? 'once' : 'for each team member'}`); return; }
    if (isQuestion(b) && String(p.answered_by) !== String(b.answered_by)) { add(b, 'answered_by', p, `when ${listOf(p.answered_by.map((r) => `the ${ROLE[r]}`))} answered it`); return; }
    if (nameOf(p) !== nameOf(b)) { add(b, 'reworded', p); return; }
    const words = ({ guidelines_md, team_note_md, intro_md, body_md, placeholder, required, source, unit }) => JSON.stringify([guidelines_md, team_note_md, intro_md, body_md, placeholder, !!required, source, unit]);
    if (words(p) !== words(b)) add(b, 'edited', p);
  });
  published.filter((p) => !draft.some((b) => b.id === p.id)).forEach((p) => add(p, 'removed', p));
  return out;
}
export const TOUCHES = ['kind', 'range', 'options', 'asked', 'answered_by', 'removed'];
export const touches = (c) => c.teams > 0 && TOUCHES.includes(c.change);
export function changesInWords(changes) {
  const n = (...k) => changes.filter((c) => k.includes(c.change)).length;
  return [[n('added'), 'added'], [n('reworded'), 'reworded'], [n('kind', 'range', 'options', 'asked', 'answered_by', 'edited'), 'changed'], [n('removed'), 'removed']]
    .filter(([k]) => k).map(([k, w], i) => (i ? `${k} ${w}` : `${plural(k, 'block')} ${w}`)).join(', ');
}

/* ───────── what the class adds ───────── */
/** How much each role is asked, for this team: a question for each member counts once per member. */
export const load = (blocks, team) => ROLES.map((role) => {
  const mine = blocks.filter((b) => isQuestion(b) && b.answered_by?.includes(role));
  return { role, questions: mine.length, answers: mine.reduce((n, b) => n + (b.asked === 'once' ? 1 : team.members.length), 0) };
});
const HINTS = [[/sprint report|retro/i, 'sprint_report'], [/release summary|acceptance criteria/i, 'release_summary'], [/test/i, 'test_report'], [/burnup|sprint plan|velocity/i, 'burnup'], [/attendance|contribution/i, 'attendance'], [/\bcode\b|repositor|style guide/i, 'repositories']];
/** The source whose words the question uses, unless its Section shows it already. */
export function evidenceFor(blocks, b) {
  if (!isQuestion(b) || b.asked !== 'once') return null;
  const source = HINTS.find(([re]) => re.test(b.question))?.[1];
  if (!source) return null;
  return ownerOf(blocks, b.id)?.items.some((x) => x.source === source) ? null : source;
}
export const studentsRead = (blocks) => blocks.filter((b) => isQuestion(b) && b.team_note_md?.trim());

/* ───────── starting points ───────── */
const q = (kind, question, extra = {}) => ({ ...blankBlock(kind, null, 'assignment'), question, ...extra });
const s = (title, intro_md = '') => ({ id: newId(), kind: 'section', title, intro_md });
const invented = {
  'tpl-retro': () => [s('This sprint'), q('long_answer', 'What went well?'), q('long_answer', 'What should we improve?'), q('number', 'How sustainable was our pace?', { min: 1, max: 5, step: 1 }), s('Next sprint'), q('long_answer', 'What is one action you will take?'), q('short_answer', 'What should this teammate keep doing?', { asked: 'each_member' })],
  'tpl-proposal': () => [s('The problem'), q('long_answer', 'What problem does this solve?'), q('long_answer', 'Who has it today?'), q('long_answer', 'What do they do about it now?'), s('The users'), q('short_answer', 'Who is the first user?'), q('long_answer', 'What will they be able to do?'), s('The first release'), q('long_answer', 'What is in it?'), q('long_answer', 'What is left out?'), q('short_answer', 'What will this teammate own?', { asked: 'each_member' })],
};
export function startFrom(id, use) {
  if (id === 'tpl-worksheet') return withoutScores(clone(data.cases.review_form_default.form.blocks));
  if (id === 'tpl-own-115a') {
    const b = withoutScores(clone(data.cases.review_form_default.form.blocks));
    const at = b.findIndex((x) => x.id === 's-comments');
    b.splice(at, 0, { ...blankBlock('long_answer', { answered_by: ['review_ta'] }, use), question: 'What would you do differently?' }, { ...blankBlock('choice', { answered_by: ['review_ta'] }, use), question: 'Is the product deployed?', options: [{ id: newId(), label: 'Yes' }, { id: newId(), label: 'No' }] });
    return b;
  }
  if (id === 'tpl-checkin' || id === 'tpl-own-midquarter') return clone(data.cases.assignment_sponsor_checkin.form.blocks);
  return invented[id]?.() || [];
}
export const counts = (blocks) => ({ sections: blocks.filter((b) => b.kind === 'section').length, questions: blocks.filter(isQuestion).length });

/** A plain reading of pasted text: a line with a # is a Section, a bulleted, numbered or indented line a question. */
export function readOutline(text) {
  const lines = text.split('\n').filter((l) => l.trim());
  const marked = lines.some((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l) || /^\s{2,}|\t/.test(l) || /^#/.test(l));
  return lines.map((l) => ({
    as: marked && (/^#/.test(l) || !/^(\s+|\s*([-*•]|\d+[.)])\s+)/.test(l)) ? 'section' : 'long_answer',
    text: l.replace(/^\s*(#+|[-*•]|\d+[.)])?\s*/, '').replace(/:\s*$/, '').trim(),
  }));
}

/** Only the four marks and paragraphs: whatever else Markdown would read is escaped, so it shows as typed. */
export const fourMarks = (md) => md.split('\n').map((l) => l.trimStart()
  .replace(/^(#{1,6}(\s|$)|>|[-+*]\s|={2,}|-{2,}|\|)/, '\\$1').replace(/^(\d+)([.)]\s)/, '$1\\$2'))
  .join('\n').replace(/~~/g, '\\~\\~').replace(/```/g, '\\`\\`\\`');
