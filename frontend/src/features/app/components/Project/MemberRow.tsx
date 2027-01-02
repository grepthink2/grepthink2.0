import { Mail, MessageCircleMore, User } from 'lucide-react';
import { GithubIcon, LinkedinIcon } from '@/components/icons/BrandIcons';
import { PersonLink } from '@/components/PersonLink/PersonLink';
import { MessageButton } from '@features/messages/components/MessageButton';
import type { ProjectMember } from './projectMembers';
import './MemberRow.scss';

interface MemberRowProps {
  member: ProjectMember;
  /** Hides the Message button on your own row. */
  currentUserId?: string;
  /** `div` where the row stands alone, not in a list. @default 'li' */
  as?: 'li' | 'div';
}

/**
 * One person: avatar, name and role, then whichever ways to reach them exist. Project details lists the
 * team with it, and the staff TSR graph shows it on its own as a contact card.
 */
export function MemberRow({ member, currentUserId, as: Row = 'li' }: MemberRowProps) {
  const { id, displayName, roleLabel, email, githubUrl, linkedInUrl, imageUrl, canMessage = true } = member;
  return (
    <Row className="member-row">
      <span className="member-row__avatar">
        {imageUrl ? <img src={imageUrl} alt="" /> : <User size={18} aria-hidden="true" />}
      </span>
      <span className="member-row__info">
        {/* No hover card here: what holds this row is itself opened by hover. */}
        <span className="member-row__name">
          {id ? <PersonLink person={{ id, name: displayName }} /> : displayName}
        </span>
        <span className="member-row__role">{roleLabel}</span>
      </span>
      <span className="member-row__links">
        {email && (
          <a className="member-row__link" href={`mailto:${email}`} title={email} aria-label={`Email ${displayName}`}>
            <Mail size={16} aria-hidden="true" />
          </a>
        )}
        {githubUrl && (
          <a
            className="member-row__link"
            href={githubUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${displayName} on GitHub`}
          >
            <GithubIcon width={16} height={16} aria-hidden="true" />
          </a>
        )}
        {linkedInUrl && (
          <a
            className="member-row__link"
            href={linkedInUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${displayName} on LinkedIn`}
          >
            <LinkedinIcon width={16} height={16} aria-hidden="true" />
          </a>
        )}
        {id && id !== currentUserId && canMessage && (
          <MessageButton toUserId={id} toUserName={displayName} className="member-row__link">
            <MessageCircleMore size={16} aria-hidden="true" />
          </MessageButton>
        )}
      </span>
    </Row>
  );
}
