import React from 'react';
import { Avatar, Badge, Button, Card, Dropdown, Icon, IconButton, Input, Menu, MenuItem, MenuSeparator, OrderControls, Popover, Table, Toggle, useReorder } from '@gt/kit';
import { Answer, Evidence, Md } from './Answer.jsx';
import { BlockEditor } from './BlockEditor.jsx';
import { KIND_ICON, MAX, ROLE, SCORES, TEAMS, blankBlock, canMove, clone, data, dropAt, evidenceFor, firstError, groups, isQuestion, load, move, nameOf, newId, ownerOf, plural, range, runs, studentsRead, summary, touches, whereabouts } from './model.js';

const icon = (name, size = 16) => <Icon name={name} size={size} aria-hidden="true" />;

/** The seven kinds, from a button. */
function AddMenu({ onAdd, full, small, quiet, label = 'Add a block', sections = true, defaultOpen = false }) {
  const [open, setOpen] = React.useState(defaultOpen);
  if (full) return small ? null : <p className="gt-fb-full" role="status">{icon('Info')} {MAX} blocks is the most a form can have. Delete one to add another.</p>;
  return (
    <Popover open={open} onClose={() => setOpen(false)} padded={false} className="gt-fb-kinds"
      anchor={<Button size="sm" variant={quiet || small ? 'ghost' : 'outline'} iconLeft={icon('Plus', 14)} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>{label}</Button>}>
      <Menu ariaLabel="Kinds of block" autoFocus={!defaultOpen}>
        {data.block_kinds.filter((k) => sections || k.kind !== 'section').map((k) => (
          <MenuItem key={k.kind} icon={icon(KIND_ICON[k.kind])} onSelect={() => { setOpen(false); onAdd(k.kind); }}>
            <span className="gt-fb-kinds__name">{k.label}</span><span className="gt-fb-kinds__about">{k.about}</span>
          </MenuItem>
        ))}
      </Menu>
    </Popover>
  );
}

const Between = (props) => <div className={`gt-fb-between${props.defaultOpen ? ' gt-fb-between--held' : ''}`}><AddMenu small {...props} /></div>;

/** Badges a block at rest wears: an error, what is new, what touches answers already given. */
function Marks({ error, change, answers }) {
  if (error) return <span className="gt-fb-mark gt-fb-mark--error">{icon('CircleAlert', 14)}{error}</span>;
  if (change && touches(change)) return <Badge tone="warning" size="sm">{plural(change.teams, 'team')} answered {change.line}</Badge>;
  if (change) return <Badge tone="info" size="sm">{{ added: 'New', reworded: 'Reworded' }[change.change] || 'Changed'}</Badge>;
  return answers ? <span className="gt-fb-mark">{plural(answers, 'team')} answered</span> : null;
}

/** A block at rest: what its reader will meet, drawn inert. The whole of it is one button, which opens it. */
function AtRest({ block, use, team, people, error, change, answers, onOpen, onDuplicate, onDelete, demo }) {
  const [menu, setMenu] = React.useState(false);
  const section = block.kind === 'section';
  const title = section ? nameOf(block) : isQuestion(block) ? nameOf(block) : block.kind === 'text' ? 'Text' : 'From GrepThink';
  const blank = section ? !block.title : isQuestion(block) && !block.question;
  return (
    <Card
      bordered divided={false} className={`gt-fb-block gt-fb-block--${block.kind}${error ? ' gt-fb-block--error' : ''}`} titleAs={section ? 'h3' : 'h4'} onClick={onOpen}
      title={<span className={blank ? 'gt-fb-blank' : undefined}><span className="gt-visually-hidden">Edit </span>{title}</span>}
      subtitle={section ? undefined : <span className="gt-fb-what">{summary(block, use)}</span>}
      actions={(
        <>
          <Marks error={error} change={change} answers={answers} />
          <span className="gt-fb-block__more">
            <Popover open={menu} onClose={() => setMenu(false)} align="end" padded={false}
              anchor={<IconButton size="sm" ariaLabel={`Actions for ${nameOf(block)}`} tooltip={false} aria-expanded={menu} onClick={() => setMenu(!menu)}>{icon('MoreHorizontal')}</IconButton>}>
              <Menu ariaLabel={`Actions for ${nameOf(block)}`} autoFocus>
                <MenuItem icon={icon('Copy')} onSelect={() => { setMenu(false); onDuplicate(); }}>Duplicate</MenuItem>
                <MenuSeparator />
                <MenuItem icon={icon('Trash2')} destructive onSelect={() => { setMenu(false); onDelete(); }}>Delete</MenuItem>
              </Menu>
            </Popover>
          </span>
        </>
      )}
    >
      <div inert="" className="gt-fb-block__reads">
        {section ? <Md>{block.intro_md}</Md> : null}
        {block.kind === 'text' ? <Md>{block.body_md || 'Nothing written yet.'}</Md> : null}
        {block.kind === 'evidence' ? <Evidence source={block.source} team={team} state={demo.evidence} /> : null}
        {isQuestion(block) ? <><Md>{block.guidelines_md}</Md><Answer block={block} team={team} people={people} /></> : null}
        {block.team_note_md?.trim() ? <div className="gt-fb-note">{icon('GraduationCap')}<div><span className="gt-fb-label">For the team</span><Md>{block.team_note_md}</Md></div></div> : null}
      </div>
    </Card>
  );
}

const cell = (block, role) => ({ block, role, key: `${block.id}-${role || ''}` });
/** Side by side: each column is a block, or one of the people who each give their own. */
export function MemberTable({ columns, team, people, live = false, roles, openId, onOpen, errors = {}, changes = {} }) {
  const cells = columns.flatMap((b) => (b.kind === 'number' && b.answered_by?.length > 1 ? b.answered_by.map((r) => cell(b, r)) : [cell(b, b.answered_by?.length === 1 ? b.answered_by[0] : null)]));
  const may = (c) => !roles || !c.block.answered_by || (c.role ? roles.includes(c.role) : c.block.answered_by.some((r) => roles.includes(r)));
  return (
    <div className="gt-fb-table">
      <Table
        dense caption={`For each team member: ${columns.map(nameOf).join(', ')}`}
        columns={[{ key: 'student', label: 'Student', rowHeader: true, render: (m) => <span className="gt-fb-person"><Avatar name={m.name} size="xs" decorative />{m.name}</span> },
          ...cells.map((c) => ({
            key: c.key, className: `gt-fb-col gt-fb-col--${c.block.kind}${openId === c.block.id ? ' gt-fb-col--open' : ''}`,
            label: (
              <span className="gt-fb-col__head" data-reorder-id={onOpen ? c.key : undefined}>
                {onOpen ? <Button size="sm" variant="ghost" aria-pressed={openId === c.block.id} data-opens={c.block.id} onClick={() => onOpen(c.block.id)}><span className="gt-visually-hidden">Edit </span>{nameOf(c.block)}</Button> : <strong>{nameOf(c.block)}</strong>}
                <span className="gt-fb-what">{c.role ? ROLE[c.role] : c.block.answered_by ? `${c.block.answered_by.length} people` : ''}</span>
                {c.block.kind === 'number' ? <span className="gt-fb-what">{range(c.block)}</span> : <span className="gt-fb-what">Short answer</span>}
                {errors[c.block.id] ? <span className="gt-fb-mark gt-fb-mark--error">{icon('CircleAlert', 14)}{errors[c.block.id]}</span> : null}
                {changes[c.block.id] ? <Badge tone="info" size="sm">{changes[c.block.id].change === 'added' ? 'New' : 'Changed'}</Badge> : null}
              </span>
            ),
            render: (m) => (may(c) ? <MemberCell c={c} m={m} live={live} /> : <span className="gt-fb-what" title={`${ROLE[c.role] || 'Someone else'} answers this`}>–<span className="gt-visually-hidden"> not yours to answer</span></span>),
          }))]}
        rows={(people || team.members).map((m) => ({ id: m.user_id, ...m }))}
      />
    </div>
  );
}
function MemberCell({ c, m, live }) {
  const [v, setV] = React.useState('');
  const n = Number(v); const wrong = c.block.kind === 'number' && v !== '' && (Number.isNaN(n) || n < c.block.min || n > c.block.max);
  return <span inert={live ? undefined : ''}><Input compact hideLabel label={`${nameOf(c.block)}, ${m.name}${c.role ? `, ${ROLE[c.role]}` : ''}`} value={v} inputMode={c.block.kind === 'number' ? 'decimal' : undefined} placeholder={c.block.kind === 'number' ? '' : c.block.placeholder} error={wrong ? `${range(c.block)}` : undefined} onChange={(e) => setV(e.target.value)} /></span>;
}

function Outline({ gs, current, onJump, errors, changes, openOwner }) {
  return (
    <ol className="gt-fb-outline">
      {gs.filter((g) => g.section).map((g) => {
        const all = [g.section, ...g.items]; const wrong = all.filter((b) => errors[b.id]).length; const changed = all.some((b) => changes[b.id]);
        return (
          <li key={g.section.id} className={current === g.section.id ? 'gt-fb-outline__here' : undefined}>
            <Button size="sm" variant="ghost" fullWidth aria-current={current === g.section.id ? 'true' : undefined} onClick={() => onJump(g.section.id)}>
              <span className="gt-fb-outline__row"><span className="gt-fb-outline__name">{nameOf(g.section)}</span>
              {wrong ? <span className="gt-fb-mark gt-fb-mark--error">{icon('CircleAlert', 14)}<span className="gt-visually-hidden">{plural(wrong, 'thing')} to fix</span></span>
                : changed ? <span className="gt-fb-what">edited</span>
                  : openOwner === g.section.id ? <Icon name="Pencil" size={14} aria-label="A block here is open" /> : <span className="gt-fb-what">{g.items.filter(isQuestion).length}<span className="gt-visually-hidden"> questions</span></span>}</span>
            </Button>
          </li>
        );
      })}
    </ol>
  );
}

/** What the switch and the notes come to, in a sentence. */
export function studentsLine(form, read) {
  if (!form.team_page_on) return read ? `Off for the whole form. Your ${plural(read, 'note')} ${read === 1 ? 'is' : 'are'} kept.` : 'Off for the whole form.';
  if (!read) return '“How you’ll be reviewed” is empty until you write a note for the team on a question.';
  return `${form.status === 'draft' ? 'Once you publish, they' : 'They'} read ${plural(read, 'question')} on “How you’ll be reviewed”: ${read === 1 ? 'the one' : 'those'} with a note for the team.`;
}

/** The five scores: part of the form, and not his to change for now. Folded, since there is nothing to do here. */
function Scores({ team, unfolded }) {
  const [open, setOpen] = React.useState(unfolded);
  const [head, ...columns] = SCORES;
  return (
    <section className="gt-fb-section gt-fb-scores" aria-label="Scores, the same in every class">
      <div className="gt-fb-scores__head">
        <IconButton size="sm" ariaLabel={`${open ? 'Fold' : 'Unfold'} Scores`} tooltip={false} aria-expanded={open} onClick={() => setOpen(!open)}>{icon(open ? 'ChevronDown' : 'ChevronRight')}</IconButton>
        <div><h3>{head.title}</h3><p className="gt-fb-what">Product, Team, Scrum and Overall for each student. These stay as they are; your form is what follows.</p></div>
        <Badge tone="neutral" size="sm" icon={icon('Lock', 12)}>Same in every class</Badge>
      </div>
      {open ? <div className="gt-fb-sheet" inert=""><MemberTable columns={columns} team={team} /></div> : null}
    </section>
  );
}

/** What this form asks of each role, for the borrowed team; and what students can read. */
function FormFacts({ form, blocks, team, onTeam, onTeamPage, onSeeStudents }) {
  const read = studentsRead(blocks).length;
  return (
    <div className="gt-fb-side">
      <div>
        <span className="gt-fb-label">Shown with</span>
        <Dropdown compact label="Team shown in the form" icon={icon('Users', 14)} value={team.id} onChange={onTeam} options={TEAMS.map((t) => ({ value: t.id, label: t.name }))} />
      </div>
      {form.use === 'final_review' ? (
        <>
          <div>
            <span className="gt-fb-label">Asked of each, for {team.name}</span>
            <dl className="gt-fb-load">{load([...SCORES, ...blocks], team).map((l) => <div key={l.role}><dt>{ROLE[l.role]}</dt><dd>{plural(l.answers, 'answer')}</dd></div>)}</dl>
          </div>
          <div>
            <span className="gt-fb-label">For students</span>
            <Toggle label="Show to students" checked={!!form.team_page_on} onChange={(e) => onTeamPage(e.target.checked)} />
            <p className="gt-fb-hint">{studentsLine(form, read)}</p>
            {read ? <Button size="sm" variant="ghost" onClick={onSeeStudents}>See their page</Button> : null}
          </div>
        </>
      ) : (
        <div>
          <span className="gt-fb-label">Asked of {form.filled_in_by === 'team' ? 'each team' : 'each student'}, on {team.name}</span>
          <p className="gt-fb-load">{plural(blocks.filter(isQuestion).reduce((n, b) => n + (b.asked === 'once' ? 1 : team.members.length - (form.filled_in_by === 'team' ? 0 : 1)), 0), 'answer')}</p>
        </div>
      )}
    </div>
  );
}

/**
 * The editor: the form itself, one column, each block as its reader will meet it. What moves and adds things stands in
 * the margin, so the form's own shape is never changed by the editing of it.
 */
export function Editor({ form, blocks, setBlocks, team, setTeam, published, changes, answers, openId, setOpenId, seen, setSeen, push, onTeamPage, onSeeStudents, onRemoveAnswered, demo = {} }) {
  const root = React.useRef(null);
  const [said, setSaid] = React.useState('');
  const [moved, setMoved] = React.useState(null);
  const [shut, setShut] = React.useState(() => new Set(demo.collapsed ? blocks.filter((b) => b.kind === 'section' && b.id !== 's-sponsor').map((b) => b.id) : []));
  const [drag, setDrag] = React.useState(demo.drag ? { id: 'b-discussion', before: 'b-contrib-member' } : null);
  const [focus, setFocus] = React.useState(0);
  const [here, setHere] = React.useState(null);
  const [lists, setLists] = React.useState(null);
  const after = React.useRef(null);
  const use = form.use;
  const gs = groups(blocks);
  const people = use === 'assignment' && form.filled_in_by === 'each_student' ? team.members.slice(1) : team.members;
  const full = blocks.length >= MAX;
  const errors = Object.fromEntries(blocks.filter((b) => seen.has(b.id) && b.id !== openId).map((b) => [b.id, firstError(b)]).filter((e) => e[1]));
  const byId = Object.fromEntries(changes.map((c) => [c.id, c]));
  useReorder(root, { order: blocks.map((b) => b.id).join(), moved });

  React.useLayoutEffect(() => {
    const go = after.current; if (!go) return; after.current = null;
    root.current?.querySelector(go)?.focus({ preventScroll: true });
  });
  // The Section in view, for the outline.
  React.useEffect(() => {
    const on = () => {
      const heads = [...root.current.querySelectorAll('[data-section]')];
      const at = heads.filter((h) => h.getBoundingClientRect().top < 220).pop() || heads[0];
      setHere(at?.dataset.section || null);
    };
    on(); window.addEventListener('scroll', on, { passive: true }); return () => window.removeEventListener('scroll', on);
  }, [blocks]);

  const close = React.useCallback((back) => {
    setOpenId((id) => { if (id) { setSeen((s) => new Set(s).add(id)); if (back) after.current = `[data-block-id="${id}"] .gt-card__link, [data-opens="${id}"]`; } return null; });
  }, [setOpenId, setSeen]);
  // A press outside keeps what was typed and closes it. A menu, a dialog or a toast is not outside.
  React.useEffect(() => {
    if (!openId || demo.hold) return undefined;
    const on = (e) => { if (!e.target.closest('[data-open-block], .gt-popover, [role="dialog"], [role="alertdialog"], .gt-toast-stack, .gt-toast, .gt-fb-table [data-opens]')) close(false); };
    document.addEventListener('pointerdown', on); return () => document.removeEventListener('pointerdown', on);
  }, [openId, close, demo.hold]);

  const open = (id) => { if (openId && openId !== id) setSeen((s) => new Set(s).add(openId)); setOpenId(id); setFocus((n) => n + 1); };
  const patch = (id) => (p) => setBlocks((bs) => bs.map((b) => (b.id === id ? { ...b, ...p } : b)));
  const say = (next, id) => setSaid(whereabouts(next, id));
  const moveBlock = (id, dir) => {
    const next = move(blocks, id, dir); if (next === blocks) return;
    setMoved(id); setBlocks(next); say(next, id);
    const owner = ownerOf(next, id)?.section?.id; setShut((s) => { if (id === owner || !s.has(owner)) return s; const n = new Set(s); n.delete(owner); return n; });
    after.current = `[data-block-id="${id}"] [data-direction="${dir}"]`;
  };
  const insert = (block, at) => { setMoved(null); setBlocks((bs) => [...bs.slice(0, at), block, ...bs.slice(at)]); };
  const add = (kind, at, more) => { const like = [...blocks.slice(0, at)].reverse().find(isQuestion); const b = { ...blankBlock(kind, like, use), ...more }; insert(b, at); open(b.id); setSaid(`${nameOf(b)} added`); };
  const duplicate = (id) => {
    const i = blocks.findIndex((b) => b.id === id); const b = { ...clone(blocks[i]), id: newId() };
    if (b.options) b.options = b.options.map((o) => ({ ...o, id: newId() }));
    if (blocks.length >= MAX) { push('info', `${MAX} blocks is the most a form can have.`); return; }
    insert(b, i + 1); open(b.id);
  };
  const remove = (id) => {
    const b = blocks.find((x) => x.id === id);
    if (answers[id]) { onRemoveAnswered(b); return; }
    const was = blocks; setMoved(null); setOpenId(null); setBlocks(blocks.filter((x) => x.id !== id));
    push('neutral', `Deleted “${nameOf(b)}”${b.kind === 'section' ? '. Its blocks stay' : ''}`, { actionLabel: 'Undo', onAction: () => { setBlocks(was); } });
  };
  const jump = (id) => { setLists(null); const el = root.current.querySelector(`[data-section="${id}"]`); el?.scrollIntoView({ block: 'start', behavior: 'instant' }); el?.querySelector('.gt-card__link')?.focus({ preventScroll: true }); };

  /* ── dragging: only the grip starts it ── */
  const grip = (id) => ({
    onDragStart: (e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); const row = e.currentTarget.closest('[data-block-id]'); if (row) e.dataTransfer.setDragImage(row, 20, 20); setTimeout(() => setDrag({ id, before: undefined }), 0); },
    onDragEnd: () => setDrag(null),
  });
  const dragged = drag && blocks.find((b) => b.id === drag.id);
  const over = (id, next) => (e) => {
    if (!drag) return; e.preventDefault();
    const r = e.currentTarget.getBoundingClientRect(); let before = e.clientY < r.top + r.height / 2 ? id : next;
    if (dragged.kind === 'section') before = nextSection(before, blocks);
    if (before !== drag.before) setDrag({ ...drag, before });
  };
  const drop = (e) => {
    if (!drag || drag.before === undefined) return; e.preventDefault();
    const next = dropAt(blocks, drag.id, drag.before); setMoved(drag.id); setBlocks(next); say(next, drag.id); setDrag(null);
  };
  const landing = (id) => drag && drag.before === id && drag.id !== id ? (
    <div className="gt-fb-landing" aria-hidden="true"><span>{dragged.kind === 'section' ? `${nameOf(dragged)} and its blocks` : `Into ${landsIn(blocks, id)}`}</span></div>
  ) : null;

  const arrows = (e) => {
    if (!e.target.classList.contains('gt-card__link') || !['ArrowDown', 'ArrowUp'].includes(e.key)) return;
    const all = [...root.current.querySelectorAll('.gt-fb-form .gt-card__link')]; const to = all[all.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : -1)];
    if (to) { e.preventDefault(); to.focus(); }
  };
  const order = (b, inline) => <OrderControls inline={inline} name={nameOf(b)} first={!canMove(blocks, b.id, 'up')} last={!canMove(blocks, b.id, 'down')} onMove={(d) => moveBlock(b.id, d)} gripProps={grip(b.id)} />;
  const editor = (b) => (
    <Card selected bordered className="gt-fb-block gt-fb-block--open">
      <BlockEditor
        key={b.id} block={b} use={use} blocks={blocks} team={team} errors={seen.has(b.id)} change={byId[b.id]} set={patch(b.id)} onKind={(n) => patch(b.id)(n)} focusKey={demo.still ? 0 : focus} demo={demo}
        order={order(b, true)} onDuplicate={() => duplicate(b.id)} onDelete={() => remove(b.id)} onClose={close}
        onUndoChange={() => { const was = byId[b.id].was; setBlocks((bs) => bs.map((x) => (x.id === b.id ? clone(was) : x))); }}
        onAddLike={() => add(b.kind, blocks.indexOf(b) + 1)}
        onAddEvidence={(source) => { insert({ id: newId(), kind: 'evidence', source }, blocks.indexOf(b) + 1); setSaid('Added under the question'); }}
        onSection={(by) => { const ids = ownerOf(blocks, b.id).items.map((x) => x.id); setBlocks((bs) => bs.map((x) => (ids.includes(x.id) && isQuestion(x) ? { ...x, answered_by: by } : x))); }}
      />
    </Card>
  );
  const nextOf = (id) => blocks[blocks.findIndex((b) => b.id === id) + 1]?.id;
  const removedAt = (id) => changes.filter((c) => c.change === 'removed' && previousKept(published, blocks, c.id) === id);
  const gone = (id) => removedAt(id).map((c) => (
    <div key={c.id} className="gt-fb-gone">
      <span>{icon('Trash2')}<span><strong>{c.name}</strong> is removed. {c.teams ? `${plural(c.teams, 'team')} answered it: their answers are kept, as from an earlier version.` : 'Nobody had answered it.'}</span></span>
      <Button size="sm" variant="outline" onClick={() => { const i = blocks.findIndex((b) => b.id === id); insert(clone(c.was), i + 1); }}>Put it back</Button>
    </div>
  ));

  const row = (b) => {
    const isOpen = openId === b.id;
    return (
      <div key={b.id} className={`gt-fb-row${isOpen ? ' gt-fb-row--open' : ''}${drag?.id === b.id ? ' gt-fb-row--lifted' : ''}`} data-block-id={b.id} data-reorder-id={b.id} data-open-block={isOpen ? '' : undefined} onDragOver={over(b.id, nextOf(b.id))} onDrop={drop}>
        {landing(b.id)}
        {isOpen ? null : <span className="gt-fb-margin">{order(b)}</span>}
        {isOpen ? editor(b) : <AtRest block={b} use={use} team={team} people={people} error={errors[b.id]} change={byId[b.id]} answers={published ? answers[b.id] : 0} onOpen={() => open(b.id)} onDuplicate={() => duplicate(b.id)} onDelete={() => remove(b.id)} demo={demo} />}
        {gone(b.id)}
        <Between full={full} onAdd={(k) => add(k, blocks.indexOf(b) + 1)} defaultOpen={demo.menu === b.id} />
      </div>
    );
  };
  const table = (cols) => {
    const o = cols.find((b) => b.id === openId); const last = cols[cols.length - 1];
    return (
      <div key={`t-${cols[0].id}`} className="gt-fb-row gt-fb-row--table" data-reorder-id={`t-${cols[0].id}`} onDragOver={over(cols[0].id, nextOf(last.id))} onDrop={drop}>
        {landing(cols[0].id)}
        <div className="gt-fb-sheet">
          <div className="gt-fb-sheet__head"><span className="gt-fb-what">For each team member, side by side</span><Button size="sm" variant="ghost" iconLeft={icon('Plus', 14)} disabled={full} onClick={() => add('number', blocks.indexOf(last) + 1, { asked: 'each_member' })}>Add a column</Button></div>
          <MemberTable columns={cols} team={team} people={people} openId={openId} onOpen={(id) => (openId === id ? close(true) : open(id))} errors={errors} changes={byId} />
        </div>
        {o ? <div className="gt-fb-row--open" data-block-id={o.id} data-open-block="">{editor(o)}</div> : null}
        {cols.map((b) => gone(b.id))}
        <Between full={full} onAdd={(k) => add(k, blocks.indexOf(last) + 1)} />
      </div>
    );
  };

  const side = <FormFacts form={form} blocks={blocks} team={team} onTeam={setTeam} onTeamPage={onTeamPage} onSeeStudents={onSeeStudents} />;
  const outline = <Outline gs={gs} current={here} onJump={jump} errors={errors} changes={byId} openOwner={openId && ownerOf(blocks, openId)?.section?.id} />;
  const anySection = gs.some((g) => g.section); const allShut = anySection && gs.every((g) => !g.section || shut.has(g.section.id));
  const collapse = anySection ? <Button size="sm" variant="ghost" iconLeft={icon(allShut ? 'ChevronDown' : 'ChevronRight', 14)} onClick={() => setShut(new Set(allShut ? [] : gs.filter((g) => g.section).map((g) => g.section.id)))}>{allShut ? 'Unfold all' : 'Fold all, to rearrange'}</Button> : null;

  return (
    <div className="gt-fb-editor" ref={root} onKeyDown={(e) => { arrows(e); if (e.key === 'Escape' && openId && !e.defaultPrevented) { e.preventDefault(); close(true); } }}>
      <span className="gt-visually-hidden" role="status">{said}</span>
      <aside className="gt-fb-rail" aria-label="About this form">
        {anySection ? <nav aria-label="Sections"><span className="gt-fb-label">Sections</span>{outline}{collapse}</nav> : null}
        {side}
      </aside>
      <div className="gt-fb-form">
        <div className="gt-fb-narrow">
          {anySection ? <Popover open={lists === 'sections'} onClose={() => setLists(null)} anchor={<Button size="sm" variant="outline" iconLeft={icon('List', 14)} aria-expanded={lists === 'sections'} onClick={() => setLists(lists === 'sections' ? null : 'sections')}>Sections</Button>}><div className="gt-fb-narrow__panel">{outline}{collapse}</div></Popover> : null}
          <Popover open={lists === 'about'} onClose={() => setLists(null)} anchor={<Button size="sm" variant="outline" iconLeft={icon('Users', 14)} aria-expanded={lists === 'about'} onClick={() => setLists(lists === 'about' ? null : 'about')}>Shown with {team.name}</Button>}><div className="gt-fb-narrow__panel">{side}</div></Popover>
        </div>
        {use === 'final_review' ? <Scores team={team} unfolded={!!demo.scores} /> : null}
        {!blocks.length ? <div className="gt-fb-empty"><p>This form is empty. Add its first block, and work down from there.</p><AddMenu onAdd={(k) => add(k, 0)} label="Add the first block" /></div> : null}
        {gs.map((g) => {
          const id = g.section?.id; const folded = shut.has(id); const end = blocks.indexOf(g.items[g.items.length - 1] || g.section) + 1; const isOpen = openId === id;
          return (
            <section key={id || 'opening'} className={`gt-fb-section${id && drag?.id === id ? ' gt-fb-section--lifted' : ''}`} data-section={id} aria-label={g.section ? nameOf(g.section) : 'Before the first section'}>
              {g.section ? (
                <div className="gt-fb-row gt-fb-row--head" data-block-id={id} data-reorder-id={id} data-open-block={isOpen ? '' : undefined} onDragOver={over(id, nextOf(id))} onDrop={drop}>
                  {landing(id)}
                  {isOpen ? null : <span className="gt-fb-margin">{order(g.section)}</span>}
                  {isOpen ? editor(g.section) : (
                    <>
                      <span className="gt-fb-fold"><IconButton size="sm" ariaLabel={`${folded ? 'Unfold' : 'Fold'} ${nameOf(g.section)}`} tooltip={false} aria-expanded={!folded} onClick={() => setShut((s) => { const n = new Set(s); if (folded) n.delete(id); else n.add(id); return n; })}>{icon(folded ? 'ChevronRight' : 'ChevronDown')}</IconButton></span>
                      <AtRest block={g.section} use={use} team={team} error={errors[id]} change={byId[id]} onOpen={() => open(id)} onDuplicate={() => duplicate(id)} onDelete={() => remove(id)} demo={demo} />
                      {folded ? <p className="gt-fb-folded gt-fb-what">{plural(g.items.length, 'block')}: {g.items.map(nameOf).slice(0, 4).join(', ')}{g.items.length > 4 ? '…' : ''}</p> : null}
                      {gone(id)}
                    </>
                  )}
                </div>
              ) : null}
              {folded ? null : (
                <>
                  {runs(g.items).map((r) => (r.columns ? table(r.columns) : row(r.block)))}
                  <div className="gt-fb-section__end"><AddMenu quiet full={full} sections={false} onAdd={(k) => add(k, end)} /></div>
                </>
              )}
            </section>
          );
        })}
        {blocks.length ? <div className="gt-fb-end" onDragOver={(e) => { if (drag) { e.preventDefault(); if (drag.before !== null) setDrag({ ...drag, before: null }); } }} onDrop={(e) => { if (drag) { e.preventDefault(); const next = dropAt(blocks, drag.id, null); setMoved(drag.id); setBlocks(next); say(next, drag.id); setDrag(null); } }}>
          {drag && drag.before === null ? landing(null) : null}
          <Button variant="outline" iconLeft={icon('Plus')} disabled={full} onClick={() => add('section', blocks.length)}>Add a section</Button>
        </div> : null}
      </div>
    </div>
  );
}
function nextSection(before, blocks) {
  if (before == null) return null;
  const i = blocks.findIndex((b) => b.id === before); const s = blocks.slice(i).find((b) => b.kind === 'section');
  return s ? s.id : null;
}
/** The Section a drop before `id` lands in: before a heading, that is the Section above it. */
function landsIn(blocks, id) {
  const i = id == null ? blocks.length : blocks.findIndex((b) => b.id === id);
  const s = [...blocks.slice(0, i)].reverse().find((b) => b.kind === 'section');
  return s ? nameOf(s) : 'the opening';
}
/** Where a removed block's trace stands: after the nearest block before it that is still in the form. */
function previousKept(published, blocks, id) {
  if (!published) return null;
  for (let i = published.findIndex((b) => b.id === id) - 1; i >= 0; i -= 1) if (blocks.some((b) => b.id === published[i].id)) return published[i].id;
  return null;
}
