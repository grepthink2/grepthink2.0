import React from 'react';
import { Avatar } from '../display/Avatar.jsx';
import { Tag } from '../display/Tag.jsx';
import { Button } from '../primitives/Button.jsx';
import { classRoleLabel, githubLink, linkedinLink } from './PeopleModel.jsx';

const G = ({ size = 16, children }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
const SchoolGlyph = () => <G><path d="M14 21v-3a2 2 0 0 0-4 0v3" /><path d="M18 4.933V21" /><path d="m4 6 7.106-3.79a2 2 0 0 1 1.788 0L20 6" /><path d="m6 11-3.52 2.147a1 1 0 0 0-.48.854V19a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5a1 1 0 0 0-.48-.853L18 11" /><path d="M6 4.933V21" /><circle cx="12" cy="9" r="2" /></G>;
const MailGlyph = () => <G><path d="m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7" /><rect x="2" y="4" width="20" height="16" rx="2" /></G>;
/* GitHub and LinkedIn: the classic outlines lucide 1.x dropped — the codebase's components/icons/BrandIcons.tsx. */
const GithubGlyph = () => <G><path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4" /><path d="M9 18c-4.51 2-5-2-7-2" /></G>;
const LinkedinGlyph = () => <G><path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" /><rect width="4" height="12" x="2" y="9" /><circle cx="4" cy="4" r="2" /></G>;
const UserPenGlyph = () => <G><path d="M11.5 15H7a4 4 0 0 0-4 4v2" /><path d="M21.378 16.626a1 1 0 0 0-3.004-3.004l-4.01 4.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z" /><circle cx="10" cy="7" r="4" /></G>;
const MessageGlyph = () => <G><path d="M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719" /><path d="M8 12h.01" /><path d="M12 12h.01" /><path d="M16 12h.01" /></G>;

/**
 * The top of a profile page (2026-11-19): a 64px Avatar (initials when there is no photo), the name (h2 — the app header's
 * h1 says "Profile"), the school, one Tag per class the viewer shares with the person ("CSE 115A · Student"), and the
 * person's links — GitHub, LinkedIn and, only when the answer carries it (a TA or instructor of a shared class, or the
 * person themself), the school email. The action: "Edit profile" on your own page (opens Settings; the page itself is
 * read-only), "Message" on anyone else's (opens a direct message, as the members panel's button does).
 */
export function ProfileHeader({ profile, onEditProfile, onMessage, className = '' }) {
  const { person, shared = [], is_self: isSelf } = profile;
  const gh = githubLink(person.github);
  const li = linkedinLink(person.linkedin);
  const links = [
    gh && { key: 'gh', href: gh.href, icon: <GithubGlyph />, label: gh.label, name: `${person.name} on GitHub`, external: true },
    li && { key: 'li', href: li.href, icon: <LinkedinGlyph />, label: li.label, name: `${person.name} on LinkedIn`, external: true },
    person.school_email && { key: 'mail', href: `mailto:${person.school_email}`, icon: <MailGlyph />, label: person.school_email, name: `Email ${person.name} at ${person.school_email}`, mono: true },
  ].filter(Boolean);
  return (
    <header className={['gt-profile-header', className].filter(Boolean).join(' ')}>
      <Avatar name={person.name} src={person.image_url || undefined} size="xl" decorative className="gt-profile-header__avatar" />
      <div className="gt-profile-header__main">
        <h2 className="gt-profile-header__name">{person.name}</h2>
        {person.school && <p className="gt-profile-header__school"><SchoolGlyph />{person.school}</p>}
        {shared.length > 0 && (
          <ul className="gt-profile-header__roles" aria-label={isSelf ? 'Your classes' : 'Classes you share'}>
            {shared.map((s) => <li key={s.class_id}><Tag>{s.class_name} · {classRoleLabel(s.role)}</Tag></li>)}
          </ul>
        )}
        {links.length > 0 ? (
          <ul className="gt-profile-header__links" aria-label="Links">
            {links.map((l) => (
              <li key={l.key}>
                <a className={['gt-profile-header__link', l.mono ? 'gt-profile-header__link--mono' : ''].filter(Boolean).join(' ')} href={l.href}
                  aria-label={l.name} {...(l.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                  {l.icon}<span>{l.label}</span>
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="gt-profile-header__nolinks">{isSelf ? 'No GitHub or LinkedIn yet.' : 'No links added.'}</p>
        )}
      </div>
      <div className="gt-profile-header__actions">
        {isSelf
          ? <Button variant="outline" size="sm" iconLeft={<UserPenGlyph />} onClick={onEditProfile}>Edit profile</Button>
          : onMessage && <Button variant="outline" size="sm" iconLeft={<MessageGlyph />} onClick={onMessage}>Message</Button>}
      </div>
    </header>
  );
}
