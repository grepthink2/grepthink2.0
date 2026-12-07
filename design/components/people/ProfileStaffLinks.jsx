import React from 'react';
import { Card } from '../display/Card.jsx';
import { staffGroups } from './PeopleModel.jsx';

const G = ({ size = 16, children }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
const ICONS = {
  board: <G><rect width="18" height="18" x="3" y="3" rx="2" /><path d="M8 7v7" /><path d="M12 7v4" /><path d="M16 7v9" /></G>, // SquareKanban
  documents: <G><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" /><path d="M14 2v5a1 1 0 0 0 1 1h5" /><path d="M10 9H8" /><path d="M16 13H8" /><path d="M16 17H8" /></G>, // FileText
  tsrs: <G><rect width="8" height="4" x="8" y="2" rx="1" ry="1" /><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" /><path d="m9 14 2 2 4-4" /></G>, // ClipboardCheck
  attendance: <G><path d="M8 2v3" /><path d="M16 2v3" /><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 9h18" /><path d="m9 15 2 2 4-4" /></G>, // CalendarCheck
};
const Chevron = () => <G size={16}><path d="m9 18 6-6-6-6" /></G>;

/**
 * "For staff" on a profile page (2026-11-19): only when the viewer is a TA or the instructor of a class they share with
 * the person, and the person is a student on a team there. Links to the staff views that exist for that team — its board,
 * its documents, the TSRs (TA review) and attendance (TA meetings) — as rows with an icon, a label, a quiet detail line and
 * a chevron. One group per such class, under the class's name when there is more than one. The card says who sees it.
 */
export function ProfileStaffLinks({ profile, onNavigate, titleAs = 'h3', className = '' }) {
  const groups = staffGroups(profile);
  if (!groups.length) return null;
  const many = groups.length > 1;
  return (
    <Card titleAs={titleAs} title="For staff" subtitle={`Only TAs and instructors of ${many ? 'these classes' : groups[0].entry.class_name} see this.`} className={['gt-profile-staff', className].filter(Boolean).join(' ')}>
      {groups.map(({ entry, links }) => (
        <div key={entry.class_id} className="gt-profile-staff__group">
          {many && <p className="gt-profile-staff__class">{entry.class_name} · {entry.team.name}</p>}
          <ul className="gt-profile-staff__links" aria-label={`${entry.class_name}, ${entry.team.name}`}>
            {links.map((l) => (
              <li key={l.key}>
                <a className="gt-profile-staff__link" href={l.path} onClick={(e) => onNavigate && onNavigate(l.path, e, l.state)}>
                  <span className="gt-profile-staff__icon">{ICONS[l.key]}</span>
                  <span className="gt-profile-staff__text"><span className="gt-profile-staff__label">{l.label}</span><span className="gt-profile-staff__detail">{l.detail}</span></span>
                  <Chevron />
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </Card>
  );
}
