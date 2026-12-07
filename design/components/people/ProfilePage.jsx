import React from 'react';
import { Card } from '../display/Card.jsx';
import { Button } from '../primitives/Button.jsx';
import { EmptyState, Skeleton } from '../feedback/EmptyState.jsx';
import { ProfileHeader } from './ProfileHeader.jsx';
import { ProfileTeams } from './ProfileTeams.jsx';
import { ProfileStaffLinks } from './ProfileStaffLinks.jsx';
import { orderShared, staffGroups, isSparse } from './PeopleModel.jsx';

const G = ({ size = 16, children }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
const LockGlyph = () => <G size={28}><circle cx="12" cy="16" r="1" /><rect x="3" y="10" width="18" height="12" rx="2" /><path d="M7 10V7a5 5 0 0 1 10 0v3" /></G>; // LockKeyhole
const EyeGlyph = () => <G size={14}><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" /><circle cx="12" cy="12" r="3" /></G>; // Eye

/**
 * A person's page, `/app/people/:userId` (2026-11-19) — `features/people/pages/PersonPage.tsx`, a lazy route. Read-only:
 * ProfileHeader in a card, then "Teams" (ProfileTeams) and, for a TA or instructor of a shared class, "For staff"
 * (ProfileStaffLinks) beside it from 1024px, under it below. Your own page adds "Edit profile" (opens Settings), a nudge
 * when nothing is filled in, and a line saying who sees the page. It shows only what the answer carries (brief §4).
 *
 * States: `loading` (Skeleton header and two cards, `aria-busy`) · `ready` · `hidden` (no class in common, or no such
 * person: one calm EmptyState, "You can't see this person", the same words for both so the page never confirms that an
 * account exists) · `failed` (EmptyState `error`, Try again).
 */
export function ProfilePage({
  profile, status = 'ready', currentClassId, onEditProfile, onMessage, onNavigate, onRetry, onHome, className = '',
}) {
  const cls = ['gt-profile', className].filter(Boolean).join(' ');
  if (status === 'loading') {
    return (
      <div className={cls} aria-busy="true">
        <span className="gt-visually-hidden" role="status">Loading profile</span>
        <Card className="gt-profile__head">
          <div className="gt-profile__ghost-head">
            <Skeleton width={64} height={64} circle />
            <div className="gt-profile__ghost-lines"><Skeleton width={220} height={22} /><Skeleton width={140} height={13} /><Skeleton width={260} height={22} radius={7} /></div>
          </div>
        </Card>
        <div className="gt-profile__body">
          <div className="gt-profile__ghost-card"><Skeleton width={72} height={16} /><Skeleton height={132} radius={7} /></div>
        </div>
      </div>
    );
  }
  if (status === 'hidden') {
    return (
      <div className={cls}>
        <EmptyState titleAs="h2" icon={<LockGlyph />} title="You can’t see this person"
          description="A profile is visible to people who share a class with its owner."
          action={onHome && <Button variant="outline" onClick={onHome}>Go to Home</Button>} />
      </div>
    );
  }
  if (status === 'failed') {
    return (
      <div className={cls}>
        <EmptyState variant="error" titleAs="h2" title="This profile didn’t load." description="Check your connection, then try again." onRetry={onRetry} />
      </div>
    );
  }
  const ordered = { ...profile, shared: orderShared(profile.shared, currentClassId) };
  const hasStaff = staffGroups(ordered).length > 0;
  const sparseSelf = profile.is_self && isSparse(profile.person);
  return (
    <div className={cls}>
      <Card className="gt-profile__head">
        <ProfileHeader profile={ordered} onEditProfile={onEditProfile} onMessage={onMessage} />
        {sparseSelf && (
          <p className="gt-profile__nudge">
            Add a photo, your school, GitHub and LinkedIn so teammates know who they are working with.{' '}
            <button type="button" className="gt-profile__nudge-link" onClick={onEditProfile}>Edit profile</button>
          </p>
        )}
      </Card>
      <div className={['gt-profile__body', hasStaff ? 'gt-profile__body--staff' : ''].filter(Boolean).join(' ')}>
        <ProfileTeams profile={ordered} onNavigate={onNavigate} />
        {hasStaff && <aside className="gt-profile__aside" aria-label="For staff"><ProfileStaffLinks profile={ordered} onNavigate={onNavigate} /></aside>}
      </div>
      {profile.is_self && <p className="gt-profile__visibility"><EyeGlyph />People who share a class with you see this page, without your school email.</p>}
    </div>
  );
}
