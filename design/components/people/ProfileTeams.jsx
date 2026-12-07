import React from 'react';
import { Card } from '../display/Card.jsx';
import { Badge } from '../display/Badge.jsx';
import { AvatarGroup } from '../display/Avatar.jsx';
import { classRoleLabel, teamPath } from './PeopleModel.jsx';

const ArrowRight = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14" /><path d="m12 5 7 7-7 7" /></svg>;

/**
 * "Teams" on a profile page (2026-11-19): one bordered Card per class the viewer shares with the person — the class (h4),
 * the term and the person's role there; then their team (the name links to the team's page), their project role as the
 * Badge's `projectRole`, the teammates as an AvatarGroup with a count, and "Open team page". A student without a team
 * says so; a TA or instructor of that class has no team row ("Teaching assistant in this class"). One list for several
 * shared classes, the viewer's current class first — no switcher (NOTES §1.5).
 */
export function ProfileTeams({ profile, onNavigate, titleAs = 'h3', className = '' }) {
  const { person, shared = [], is_self: isSelf } = profile;
  const T = titleAs;
  const nav = (path) => (e) => onNavigate && onNavigate(path, e);
  return (
    <section className={['gt-profile-teams', className].filter(Boolean).join(' ')} aria-label="Teams">
      <T className="gt-profile-section__title">Teams</T>
      {!shared.length ? (
        <p className="gt-profile-teams__none">{isSelf ? 'You are not in a class yet.' : 'No classes in common.'}</p>
      ) : (
        <div className="gt-profile-teams__grid">
          {shared.map((s) => {
            const mates = s.team ? s.team.members.filter((m) => m.id !== person.id) : [];
            return (
              <Card key={s.class_id} bordered titleAs="h4" title={s.class_name} subtitle={[s.term, classRoleLabel(s.role)].filter(Boolean).join(' · ')} className="gt-profile-team">
                {s.team ? (
                  <div className="gt-profile-team__body">
                    <div className="gt-profile-team__row">
                      <a className="gt-profile-team__name" href={teamPath(s.team.project_id)} onClick={nav(teamPath(s.team.project_id))}>{s.team.name}</a>
                      {s.team.project_role && <Badge projectRole={s.team.project_role} />}
                    </div>
                    {mates.length > 0 && (
                      <div className="gt-profile-team__mates">
                        <AvatarGroup names={mates.map((m) => m.name)} max={5} size="sm" />
                        <span className="gt-profile-team__count">{mates.length} teammate{mates.length === 1 ? '' : 's'}</span>
                      </div>
                    )}
                    <a className="gt-profile-team__open" href={teamPath(s.team.project_id)} onClick={nav(teamPath(s.team.project_id))}
                      aria-label={`Open ${s.team.name}'s team page`}>Open team page<ArrowRight /></a>
                  </div>
                ) : (
                  <p className="gt-profile-team__empty">
                    {s.role === 'ta' ? 'Teaching assistant in this class.' : s.role === 'instructor' ? 'Teaches this class.' : isSelf ? 'You are not on a team in this class yet.' : 'Not on a team in this class yet.'}
                  </p>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </section>
  );
}
