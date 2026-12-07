import React from 'react';

/**
 * The app header's right-hand group (header notifications, 2026-11-19) — `Layout/Header.tsx`'s `.app-header__right`.
 * Lays out, in this order, `NotificationsBell`, `SearchTrigger` and `ProfileMenu`: one family with one height (36px, and 44px
 * at the header's 768px breakpoint, where the search trigger drops to its icon and the profile button to its avatar), one
 * radius, one surface (white, the card shadow, a transparent 1px border, the canvas grey on hover and while open) and one
 * icon size and stroke (18px lucide outlines). The three pieces carry those values themselves; this wrapper adds the 12px
 * gap (8px on phones) and switches the phone sizes together, so they never drift apart at one width.
 */
export function HeaderActions({ children, className = '', ...rest }) {
  return <div className={['gt-header-actions', className].filter(Boolean).join(' ')} {...rest}>{children}</div>;
}
