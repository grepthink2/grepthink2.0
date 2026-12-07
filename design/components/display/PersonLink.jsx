import React from 'react';
import { Popover } from '../feedback/Popover.jsx';
import { Avatar } from './Avatar.jsx';
import { PROJECT_ROLES } from './Badge.jsx';

const ArrowRight = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14" /><path d="m12 5 7 7-7 7" /></svg>;

/** Hover intent, the same as the project page's members panel: the pointer rests this long before the card opens… */
const OPEN_DELAY_MS = 150;
/** …and may stray this long (across the gap into the card) before it closes. */
const CLOSE_DELAY_MS = 300;

/** "product owner" / "product_owner" → "Product Owner". */
export function projectRoleLabel(role) {
  if (!role) return null;
  const key = String(role).trim().toLowerCase().replace(/\s+/g, '_');
  return (PROJECT_ROLES[key] || [null, null])[1];
}

/**
 * A small card about a person (header notifications & profiles, 2026-11-19): a 48px Avatar, the name, one line for their
 * role in the class you share ("Student · CSE 115A"), one for their team ("Trailhead · Product Owner") and "View profile".
 * It shows only what the row it opens from already showed — it adds nothing the viewer could not see there. The content of
 * PersonLink's hover card; usable on its own (a gallery, a list's detail pane).
 */
export function PersonHoverCard({ person, roleLine, teamLine, href, onNavigate, className = '' }) {
  const to = href || `/app/people/${person.id}`;
  return (
    <div className={['gt-person-card', className].filter(Boolean).join(' ')}>
      <div className="gt-person-card__top">
        <Avatar name={person.name} src={person.image_url || undefined} size="lg" decorative />
        <div className="gt-person-card__text">
          <p className="gt-person-card__name">{person.name}</p>
          {roleLine && <p className="gt-person-card__line">{roleLine}</p>}
          {teamLine && <p className="gt-person-card__line">{teamLine}</p>}
        </div>
      </div>
      <a className="gt-person-card__view" href={to} onClick={(e) => onNavigate && onNavigate(to, e)}>
        View profile<ArrowRight />
      </a>
    </div>
  );
}

/**
 * A person's name as a link to their page, `/app/people/:userId` (2026-11-19) — the one way a name becomes a link: a
 * roster row, a team's member list, a message header, a document's "saved by" line. `variant="inline"` (inside a sentence)
 * keeps a quiet underline at rest, so the link is not told apart by colour alone; `plain` (a table's first cell, a list
 * row, a heading) underlines on hover and focus. The colour is the text's own, never the accent blue.
 *
 * With `card` ({ roleLine, teamLine } from data the row already holds) the name also opens PersonHoverCard on pointer
 * hover — 150ms intent, 300ms grace to move into the card, Esc closes it (WCAG 1.4.13: dismissible, hoverable, persistent).
 * Never on touch and never on keyboard focus: there the link goes straight to the page, which shows the same and more.
 */
export function PersonLink({ person, href, card, variant = 'plain', children, onNavigate, className = '', ...rest }) {
  const to = href || `/app/people/${person.id}`;
  const [open, setOpen] = React.useState(false);
  const openTimer = React.useRef();
  const closeTimer = React.useRef();
  React.useEffect(() => () => { window.clearTimeout(openTimer.current); window.clearTimeout(closeTimer.current); }, []);
  const enter = (e) => {
    if (!card || e.pointerType === 'touch') return;
    window.clearTimeout(closeTimer.current);
    if (!open) { window.clearTimeout(openTimer.current); openTimer.current = window.setTimeout(() => setOpen(true), OPEN_DELAY_MS); }
  };
  const leave = () => {
    window.clearTimeout(openTimer.current);
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setOpen(false), CLOSE_DELAY_MS);
  };
  const close = React.useCallback(() => setOpen(false), []);
  const link = (
    <a className={['gt-person-link', `gt-person-link--${variant}`, className].filter(Boolean).join(' ')} href={to}
      onClick={(e) => { setOpen(false); if (onNavigate) onNavigate(to, e); }} {...rest}>
      {children || person.name}
    </a>
  );
  if (!card) return link;
  return (
    <span className="gt-person-link-wrap" onPointerEnter={enter} onPointerLeave={leave}>
      <Popover open={open} onClose={close} placement="bottom" align="start" size="sm" className="gt-person-link__popover" anchor={link}>
        <PersonHoverCard person={person} roleLine={card.roleLine} teamLine={card.teamLine} href={to} onNavigate={onNavigate} />
      </Popover>
    </span>
  );
}
