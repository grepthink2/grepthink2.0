import React, { useEffect, useRef, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useAuth } from '@/lib/auth';
import { ChevronLeft, Menu } from 'lucide-react';
import { useClass, useSelectedClassRole } from '@/lib/classContext';
import { NotificationsBell } from '@features/notifications/components/NotificationsBell';
import ProfileMenu from './ProfileMenu';
import { SearchTrigger } from '@features/search/components/SearchTrigger';
import { buildBreadcrumbs, parentCrumb } from './breadcrumbs';
import { ClassDetails } from './ClassDetails';
import './Header.scss';

const pageTitles: Record<string, string> = {
  '/app/home': 'Home',
  '/app/messages': 'Messages',
  '/app/my-classes': 'My Classes',
  '/app/analytics': 'Analytics',
  '/app/help-center': 'Help Center',
};

/** Pages with an id in their path, named by their prefix. */
const prefixTitles: [prefix: string, title: string][] = [
  ['/app/messages/', 'Messages'],
  ['/app/people/', 'Profile'],
  ['/app/help-center/', 'Help Center'],
];

function standaloneTitleFor(path: string): string {
  return pageTitles[path] ?? prefixTitles.find(([prefix]) => path.startsWith(prefix))?.[1] ?? 'GrepThink';
}

interface HeaderProps {
  onOpenSettings: () => void;
  /** Toggle the off-canvas nav drawer (mobile only). */
  onToggleNav: () => void;
  /** Open the ⌘K palette (AppView owns it). */
  onOpenSearch: () => void;
  /** Warm the search index on hover/focus of the trigger. */
  onPrefetchSearch: () => void;
}

const Header: React.FC<HeaderProps> = ({ onOpenSettings, onToggleNav, onOpenSearch, onPrefetchSearch }) => {
  const location = useLocation();
  const navigate = useNavigate();
  // AuthProvider reads the profile once, and again when Settings saves it.
  const { avatarUrl } = useAuth();
  const { selectedClass } = useClass();
  // Breadcrumbs and the class details follow your role in the selected class.
  const classRole = useSelectedClassRole();

  const headerRef = useRef<HTMLElement>(null);

  // Publish the header's height on the app view as --gt-app-header-h, so content that sticks or
  // scrolls under this sticky header (the schedule's day headings) clears it. A class page's header
  // grows with its breadcrumbs; without a ResizeObserver the stylesheet's 64px stands.
  useEffect(() => {
    const header = headerRef.current;
    const view = header?.closest<HTMLElement>('.app-view');
    if (!header || !view || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => {
      const height = entry.borderBoxSize?.[0]?.blockSize ?? header.getBoundingClientRect().height;
      view.style.setProperty('--gt-app-header-h', `${Math.round(height)}px`);
    });
    observer.observe(header);
    return () => {
      observer.disconnect();
      view.style.removeProperty('--gt-app-header-h');
    };
  }, []);

  const path = location.pathname;

  const breadcrumbs = useMemo(
    () =>
      buildBreadcrumbs(
        path,
        classRole === 'instructor' ? 'instructor' : 'student',
        selectedClass?.name,
        location.state,
      ),
    [path, classRole, selectedClass?.name, location.state],
  );
  const parent = parentCrumb(breadcrumbs);
  const isClassRoute = breadcrumbs !== null;
  const showInstructorClassMeta = isClassRoute && classRole === 'instructor';
  const standaloneTitle = standaloneTitleFor(path);

  return (
    <header ref={headerRef} className={`app-header${isClassRoute ? ' app-header--class' : ''}`}>
      {/* Mobile-only: open the off-canvas nav drawer */}
      <button
        className="app-header__menu-button"
        onClick={onToggleNav}
        aria-label="Open menu"
      >
        <Menu size={22} />
      </button>

      {/* Mobile-only: the title is the page's name alone there, so this leads to the page above it */}
      {parent && (
        <button
          type="button"
          className="app-header__back"
          onClick={() => navigate(parent.path)}
          aria-label={`Back to ${parent.label}`}
        >
          <ChevronLeft size={22} />
        </button>
      )}

      {/* Left: Page Title */}
      <div className="app-header__title-block">
        <h1 className="app-header__page-title">
          {breadcrumbs ? (
            breadcrumbs.map((crumb, i) => (
              <React.Fragment key={i}>
                {i > 0 && <span className="app-header__breadcrumb-separator"> &gt; </span>}
                {crumb.path ? (
                  <button
                    type="button"
                    className="app-header__breadcrumb-link"
                    onClick={() => navigate(crumb.path!)}
                  >
                    {crumb.label}
                  </button>
                ) : (
                  <span className="app-header__breadcrumb-rest">{crumb.label}</span>
                )}
              </React.Fragment>
            ))
          ) : (
            standaloneTitle
          )}
        </h1>
        {showInstructorClassMeta && selectedClass && (
          <ClassDetails description={selectedClass.description} accessCode={selectedClass.course_code} />
        )}
      </div>

      {/* Right: the header family, one height, surface and icon size: notifications, search, profile */}
      <div className="gt-header-actions">
        <NotificationsBell />

        {/* Global search (⌘K) — the palette itself is mounted in AppView. */}
        <SearchTrigger onOpen={onOpenSearch} onPrefetch={onPrefetchSearch} />

        {/* Profile menu, with What's new */}
        <ProfileMenu avatarUrl={avatarUrl} onOpenSettings={onOpenSettings} />
      </div>
    </header>
  );
};

export default Header;
