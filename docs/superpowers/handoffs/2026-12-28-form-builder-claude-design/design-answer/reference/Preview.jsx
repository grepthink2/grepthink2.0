import React from 'react';
import { Alert, Avatar, Button, Card, Dropdown, EmptyState, Icon, SegmentedControl, Toggle } from '@gt/kit';
import { Answer, Evidence, Md } from './Answer.jsx';
import { MemberTable, studentsLine } from './Editor.jsx';
import { ROLE, SCORES, TEAMS, data, groups, isQuestion, listOf, nameOf, runs, studentsRead } from './model.js';

const icon = (name, size = 16) => <Icon name={name} size={size} aria-hidden="true" />;
const VIEWERS = [{ value: 'review_ta', label: 'Review TA' }, { value: 'meeting_ta', label: 'Meeting TA' }, { value: 'instructor', label: 'Instructor' }, { value: 'student', label: 'Student' }];

function StudentPage({ form, blocks, team, onTeamPage }) {
  const read = studentsRead(blocks);
  if (!form.team_page_on) return <Card><EmptyState size="card" icon={icon('EyeOff', 18)} title="Students do not have this page" description="“Show to students” is off for the whole form." action={<Button size="sm" onClick={() => onTeamPage(true)}>Show to students</Button>} /></Card>;
  if (!read.length) return <Card><EmptyState size="card" title="Nothing here yet" description="Your instructor has not written anything for your team." /></Card>;
  const p = data.preview_team; const mine = team.id === p.project.id;
  return (
    <Card>
      <div className="gt-fb-guide">
        <header><h2>How you’ll be reviewed</h2><p>{team.name}{mine ? `, Mar 16 at 2:00 PM. ${p.review_ta.name} reviews you, with ${p.meeting_ta.name} and ${data.instructor.name}.` : '. Your time shows here once you have signed up.'}</p></header>
        {groups(blocks).filter((g) => g.items.some((b) => read.includes(b))).map((g) => (
          <section key={g.section?.id || 'opening'}>
            {g.section ? <h3>{nameOf(g.section)}</h3> : null}
            {g.items.filter((b) => read.includes(b)).map((b) => <div key={b.id} className="gt-fb-guide__item"><h4>{nameOf(b)}</h4><Md>{b.team_note_md}</Md></div>)}
          </section>
        ))}
      </div>
    </Card>
  );
}

/** The form as one of its readers gets it. It takes input, and keeps none of it. */
export function Preview({ form, blocks, team, setTeam, viewer, setViewer, onTeamPage, demo = {} }) {
  const review = form.use === 'final_review';
  const people = !review && form.filled_in_by === 'each_student' ? team.members.slice(1) : team.members;
  const who = review ? viewer : 'student';
  const roles = review ? [viewer] : undefined;
  const mine = (b) => !review || b.answered_by.includes(viewer);
  return (
    <div className="gt-fb-preview">
      <div className="gt-fb-preview__bar">
        <Dropdown compact label="Team" icon={icon('Users', 14)} value={team.id} onChange={setTeam} options={TEAMS.map((t) => ({ value: t.id, label: t.name }))} />
        {review ? <SegmentedControl size="sm" ariaLabel="Seen as" value={viewer} onChange={setViewer} options={VIEWERS} /> : <span className="gt-fb-person"><Avatar name={team.members[0].name} size="xs" decorative />{form.filled_in_by === 'team' ? `Anyone on ${team.name}, once for the team` : `As ${team.members[0].name}, a student on ${team.name}`}</span>}
      </div>
      <Alert tone="info">{review && who === 'student' ? `${studentsLine(form, studentsRead(blocks).length)} They never see guidelines, scores or answers.` : 'Try it: this is a preview, and nothing you type here is saved.'}</Alert>
      {review && who === 'student' && form.team_page_on ? <Toggle label="Show to students" checked onChange={() => onTeamPage(false)} /> : null}
      {review && who === 'student' ? <StudentPage form={form} blocks={blocks} team={team} onTeamPage={onTeamPage} /> : groups(review ? [...SCORES, ...blocks] : blocks).map((g) => {
        // A Section with nothing in it for this reader is left out, unless it holds something to read.
        const others = g.items.filter((b) => isQuestion(b) && !mine(b));
        const items = g.items.filter((b) => !isQuestion(b) || mine(b) || (b.asked === 'each_member' && b.kind === 'number'));
        if (review && !g.items.some((b) => isQuestion(b) && mine(b))) return null;
        const rest = others.filter((b) => !items.includes(b));
        return (
          <Card key={g.section?.id || 'opening'}>
            <div className="gt-fb-paper">
              {g.section ? <header><h2>{nameOf(g.section)}</h2><Md>{g.section.intro_md}</Md></header> : null}
              {runs(items).map((r) => (r.columns ? <MemberTable key={r.columns[0].id} columns={r.columns} team={team} people={people} live roles={roles} /> : (
                <div key={r.block.id} className="gt-fb-paper__block">
                  {r.block.kind === 'text' ? <Md>{r.block.body_md}</Md> : null}
                  {r.block.kind === 'evidence' ? <Evidence source={r.block.source} team={team} live state={demo.evidence} /> : null}
                  {isQuestion(r.block) ? <><h3>{nameOf(r.block)}{r.block.required ? <span className="gt-fb-what"> Required</span> : null}</h3><Md>{r.block.guidelines_md}</Md><Answer key={`${team.id}-${viewer}`} block={r.block} team={team} people={people} roles={roles} live /></> : null}
                </div>
              )))}
              {rest.length ? <p className="gt-fb-what">{listOf([...new Set(rest.flatMap((b) => b.answered_by))].map((x) => `The ${ROLE[x]}`))} also answers {listOf(rest.map((b) => `“${nameOf(b)}”`))}.</p> : null}
            </div>
          </Card>
        );
      })}
    </div>
  );
}
