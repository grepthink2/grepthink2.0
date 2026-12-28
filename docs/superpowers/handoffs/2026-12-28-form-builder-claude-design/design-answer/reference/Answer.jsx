import React from 'react';
import { Avatar, Badge, Button, Checkbox, Icon, Input, MarkdownText, RadioGroup, Skeleton, Textarea } from '@gt/kit';
import { ROLE, SOURCES, SOURCE_ICON, fourMarks, range } from './model.js';

export const Md = ({ children, className = '' }) => (children?.trim() ? <div className={`gt-fb-md ${className}`}><MarkdownText>{fourMarks(children)}</MarkdownText></div> : null);
const noop = () => {};

/** One input of a question's kind, as its reader meets it. */
export function OneInput({ block, label, hideLabel = true, compact = false, live = false, autoId }) {
  const [v, setV] = React.useState('');
  const [several, setSeveral] = React.useState([]);
  const common = { label, hideLabel, value: v, onChange: live ? (e) => setV(e.target.value) : noop };
  if (block.kind === 'short_answer') return <Input {...common} compact={compact} placeholder={block.placeholder} />;
  if (block.kind === 'long_answer') return <Textarea {...common} rows={compact ? 2 : 3} placeholder={block.placeholder} />;
  if (block.kind === 'number') {
    const n = Number(v); const out = live && v !== '' && (Number.isNaN(n) || n < block.min || n > block.max);
    return <Input {...common} compact={compact} inputMode="decimal" className="gt-fb-number" suffix={block.unit || undefined} placeholder={compact ? '' : range({ ...block, unit: '' })} error={out ? (compact ? ' ' : `Use ${range(block)}`) : undefined} />;
  }
  if (block.multiple) {
    return (
      <div role="group" aria-label={label} className="gt-fb-checks">
        {block.options.map((o) => <Checkbox key={o.id} label={o.label || 'Empty option'} checked={several.includes(o.id)} onChange={live ? () => setSeveral((x) => (x.includes(o.id) ? x.filter((y) => y !== o.id) : [...x, o.id])) : noop} />)}
      </div>
    );
  }
  return <RadioGroup name={autoId} legend={<span className="gt-visually-hidden">{label}</span>} value={v} onChange={live ? setV : noop} options={block.options.map((o) => ({ value: o.id, label: o.label || 'Empty option' }))} />;
}

/** The whole answer of a question: once or for each member, by one role or several. `roles` are those that may type here. */
export function Answer({ block, team, roles, live = false, people }) {
  const by = block.answered_by || [null];
  const members = people || team.members;
  const mine = roles ? by.filter((r) => roles.includes(r)) : by;
  const name = (extra) => [block.question || 'Untitled question', ...extra].filter(Boolean).join(', ');
  const one = (role, member) => <OneInput key={role} block={block} live={live} compact={!!member} autoId={`${block.id}-${role}-${member?.user_id || ''}-${live}`} hideLabel={mine.length < 2} label={mine.length < 2 ? name([member?.name]) : ROLE[role]} />;
  if (block.asked === 'once') return <div className={mine.length > 1 ? 'gt-fb-several' : undefined}>{mine.map((r) => one(r))}</div>;
  return (
    <ul className={`gt-fb-members${block.kind === 'long_answer' || block.kind === 'choice' ? ' gt-fb-members--tall' : ''}`}>
      {members.map((m) => (
        <li key={m.user_id}>
          <span className="gt-fb-person"><Avatar name={m.name} size="xs" decorative />{m.name}</span>
          <div className={mine.length > 1 ? 'gt-fb-several' : undefined}>{mine.map((r) => one(r, m))}</div>
        </li>
      ))}
    </ul>
  );
}

function Burnup({ scope_hours: scope, done_by_day: done }) {
  const x = (i) => (i / (done.length - 1)) * 200; const y = (v) => 48 - (v / scope) * 44;
  return (
    <svg className="gt-fb-burnup" viewBox="0 0 200 50" preserveAspectRatio="none" role="img" aria-label={`${done[done.length - 1]} of ${scope} hours done over ${done.length - 1} days`}>
      <path d={`M0 ${y(scope)}H200`} stroke="var(--gt-chart-context-line)" strokeWidth="1.5" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
      <path d={`M${done.map((v, i) => `${x(i)} ${y(v)}`).join('L')}`} fill="none" stroke="var(--gt-chart-1)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
const STATE = { finalized: ['success', 'Finalized'], draft: ['info', 'Draft'] };
/** What GrepThink already holds about this team, beside the question it helps answer. */
export function Evidence({ source, team, state, live = false }) {
  const s = SOURCES[source];
  const shown = state || team.evidence;
  const d = s[shown === 'empty' ? 'empty' : 'with_data'];
  return (
    <div className="gt-evidence">
      <span className="gt-evidence__icon"><Icon name={SOURCE_ICON[source]} size={18} aria-hidden="true" /></span>
      <div className="gt-evidence__what">
        <div className="gt-evidence__head"><span className="gt-evidence__name">{team.name}’s {s.label.toLowerCase().replace('ta ', 'TA ')}</span>{shown !== 'loading' && STATE[d.state] ? <Badge tone={STATE[d.state][0]} size="sm">{STATE[d.state][1]}</Badge> : null}</div>
        {shown === 'loading' ? <Skeleton width="55%" height={13} /> : <div className="gt-evidence__line">{d.line}</div>}
        {shown !== 'loading' && d.done_by_day ? <Burnup {...d} /> : null}
        {shown !== 'loading' && d.by_member ? (
          <ul className="gt-evidence__people">{team.members.map((m, i) => <li key={m.user_id}><Avatar name={m.name} size="xs" decorative />{m.name.split(' ')[0]} <strong>{d.by_member[i % 4].present} of 9</strong></li>)}</ul>
        ) : null}
        {shown !== 'loading' && d.repos ? <div className="gt-evidence__line">{d.repos.map((r) => r.url.replace('https://', '').replace('tidepool', team.name.toLowerCase().replace(' ', '-'))).join(', ')}</div> : null}
      </div>
      {shown !== 'loading' && d.open ? <Button size="sm" variant="outline" tabIndex={live ? undefined : -1} iconRight={<Icon name="ExternalLink" size={14} aria-hidden="true" />}>{d.open}</Button> : null}
    </div>
  );
}
