import React, { useCallback, useState, useRef, useEffect, useLayoutEffect, startTransition } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { ChevronDown, ExternalLink, GraduationCap } from 'lucide-react';
import { activeItemPath, buildSidebarConfig, SIDEBAR_HOVER } from '../../config/sidebar';
import { CLASS_ROLE_LABELS, pathAfterClassSwitch } from '../../config/routePermissions';
import { Menu, MenuItem } from '@/components/Menu/Menu';
import { Popover } from '@/components/Popover/Popover';
import { UnreadBadge } from '@/components/UnreadBadge/UnreadBadge';
import { useHeld, usePresence } from '@/components/hooks/usePresence';
import { useAuth } from '@/lib/auth';
import { useClass, useSelectedClassRole } from '@/lib/classContext';
import { externalTasksHref } from '@/lib/externalTasksUrl';
import { OPEN_CLASS_SELECTOR_EVENT } from '@/lib/openClassSelector';
import { usePreview } from '@/lib/previewContext';
import { useUnreadTotal } from '@features/messages/hooks/useUnreadTotal';
import wordmark from '@assets/grepthink-wordmark-text.svg?url';
import mark from '@assets/grepthink-mark.svg?url';
import './Sidebar.scss';

interface SidebarProps {
  onOpenCreateClass?: () => void;
  onOpenJoinClass?: () => void;
  onOpenSettings?: () => void;
  /** The sidebar's own element, which AppView watches while the phone drawer leaves. */
  rootRef?: React.RefObject<HTMLDivElement | null>;
  /** Whether the phone's drawer is open (mobile only). */
  mobileOpen?: boolean;
  /** The drawer is on its way out: still in sight, and taking no pointer. */
  mobileLeaving?: boolean;
  /** Close the mobile drawer (called after navigating). */
  onMobileClose?: () => void;
}

/** Phones get the off-canvas drawer instead of the rail. */
const MOBILE_QUERY = '(max-width: 768px)';
/** A touch screen cannot hover, so the sidebar stays open on it. */
const NO_HOVER_QUERY = '(hover: none)';

const matches = (query: string) => typeof window !== 'undefined' && window.matchMedia(query).matches;

const Sidebar: React.FC<SidebarProps> = ({
  onOpenCreateClass, onOpenJoinClass, onOpenSettings, rootRef, mobileOpen, mobileLeaving, onMobileClose,
}) => {
  const [isMobile, setIsMobile] = useState(() => matches(MOBILE_QUERY));
  const [noHover, setNoHover] = useState(() => matches(NO_HOVER_QUERY));
  const [hovered, setHovered] = useState(false);
  const [focusHeld, setFocusHeld] = useState(false);
  const [showClassDropdown, setShowClassDropdown] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const ownRef = useRef<HTMLDivElement>(null);
  const sidebarRef = rootRef ?? ownRef;
  const classMenuPanelRef = useRef<HTMLElement | null>(null);
  // Opened from its button, the class menu takes focus; opened for a page that asks, the button has it.
  const [menuTakesFocus, setMenuTakesFocus] = useState(false);
  // Bumped each time a page asks for the class selector.
  const [selectorAsked, setSelectorAsked] = useState(0);
  const selectorRef = useRef<HTMLButtonElement>(null);
  const openTimer = useRef<number | undefined>(undefined);
  const closeTimer = useRef<number | undefined>(undefined);
  // The last input was a pointer's: the focus that follows is its doing, not the keyboard's. So is focus that a menu
  // passes on, or that the browser gives back with the tab.
  const byPointer = useRef(false);

  const { canCreateClasses } = useAuth();
  const { isPreviewing } = usePreview();
  const classRole = useSelectedClassRole();
  const { sidebarClasses, selectedClass, setSelectedClass, showSchoolSwitcher } = useClass();
  const unreadTotal = useUnreadTotal();

  // The top sections follow what the account can do, except that "View class as student" shows
  // a student account's; the class section, your role in the selected class (TAs get the student
  // groups plus "TA Review"), with the class's "Tasks - External" link when it has a usable one.
  const externalTasksUrl = externalTasksHref(selectedClass?.external_tasks_url);
  const sidebarConfig = React.useMemo(
    () => buildSidebarConfig({ canCreateClasses: canCreateClasses && !isPreviewing, classRole, externalTasksUrl }),
    [canCreateClasses, isPreviewing, classRole, externalTasksUrl],
  );
  const activePath = activeItemPath(sidebarConfig, location.pathname);
  // Label each class with your role only when the list mixes roles.
  const mixedRoles = new Set(sidebarClasses.map((c) => c.my_role)).size > 1;

  // What the class menu shows. It stays as it was while the menu leaves: a pick changes the class under it.
  const classMenu = useHeld(
    showClassDropdown ? { classes: sidebarClasses, selectedId: selectedClass?.id, mixedRoles } : null,
  );
  // The Popover's own presence, read from its panel: the rail waits for the menu.
  const { mounted: classMenuShown } = usePresence(showClassDropdown, classMenuPanelRef);

  // Follow the breakpoints: the phone drawer and a touch screen's sidebar are always open.
  useEffect(() => {
    const mobile = window.matchMedia(MOBILE_QUERY);
    const hoverless = window.matchMedia(NO_HOVER_QUERY);
    const onMobile = (event: MediaQueryListEvent) => setIsMobile(event.matches);
    const onHoverless = (event: MediaQueryListEvent) => setNoHover(event.matches);
    mobile.addEventListener('change', onMobile);
    hoverless.addEventListener('change', onHoverless);
    return () => {
      mobile.removeEventListener('change', onMobile);
      hoverless.removeEventListener('change', onHoverless);
    };
  }, []);

  useEffect(() => {
    const onPointer = () => {
      byPointer.current = true;
    };
    // Not a shortcut: Ctrl+Tab leaves for another browser tab.
    const onKey = (event: KeyboardEvent) => {
      if (!event.ctrlKey && !event.metaKey && !event.altKey) byPointer.current = false;
    };
    document.addEventListener('pointerdown', onPointer, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onPointer, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, []);

  // The rail's timers die with it.
  useEffect(
    () => () => {
      window.clearTimeout(openTimer.current);
      window.clearTimeout(closeTimer.current);
    },
    [],
  );

  // The desktop rail opens once the pointer has rested on it and closes a moment after the pointer
  // leaves. Keyboard focus inside it holds it open (the focus a click gives does not: the pointer
  // decides then), and so does the class menu, until it has left: a closing rail would clip it.
  const expanded = isMobile || noHover || hovered || focusHeld || classMenuShown;

  const handlePointerEnter = (event: React.PointerEvent) => {
    if (event.pointerType === 'touch') return;
    window.clearTimeout(closeTimer.current);
    if (hovered) return;
    window.clearTimeout(openTimer.current);
    openTimer.current = window.setTimeout(() => setHovered(true), SIDEBAR_HOVER.openDelayMs);
  };

  const handlePointerLeave = (event: React.PointerEvent) => {
    if (event.pointerType === 'touch') return;
    window.clearTimeout(openTimer.current);
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setHovered(false), SIDEBAR_HOVER.closeDelayMs);
  };

  const handleFocus = () => {
    if (byPointer.current) return;
    setFocusHeld(true);
  };

  const handleBlur = (event: React.FocusEvent<HTMLDivElement>) => {
    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
    setFocusHeld(false);
  };

  /** The interaction is over: the pointer decides again, whatever stays focused in the sidebar. */
  const releaseFocusHold = () => setFocusHeld(false);

  // Browser tab title prefix — `(N) GrepThink` when there are unread messages.
  useEffect(() => {
    if (unreadTotal > 0) {
      document.title = `(${unreadTotal}) GrepThink`;
    } else {
      document.title = 'GrepThink';
    }
  }, [unreadTotal]);

  /** Let go of the focus hold and close the off-canvas drawer after a selection on mobile. */
  const finishSelection = () => {
    releaseFocusHold();
    onMobileClose?.();
  };

  const handleNavigation = (path: string) => {
    if (path === '/app/create-class' && onOpenCreateClass) {
      onOpenCreateClass();
    } else if (path === '/app/join-class' && onOpenJoinClass) {
      onOpenJoinClass();
    } else if (path === '/app/settings' && onOpenSettings) {
      onOpenSettings();
    } else if (path === '/app/help-center') {
      window.open('/contact', '_blank', 'noopener,noreferrer');
    } else {
      navigate(path);
    }
    finishSelection();
  };

  // Esc, a press outside and a pick all come here. Focus in the menu goes back to its button, as its rows are about
  // to go; focus elsewhere stays there. Stable, so Popover does not attach its listeners again.
  const closeClassMenu = useCallback(() => {
    if (classMenuPanelRef.current?.contains(document.activeElement)) selectorRef.current?.focus({ preventScroll: true });
    setShowClassDropdown(false);
  }, []);

  const toggleClassMenu = () => {
    if (showClassDropdown) {
      closeClassMenu();
      return;
    }
    setMenuTakesFocus(true);
    setShowClassDropdown(true);
  };

  // Tab out of the menu closes it. Focus going nowhere is not that: Safari blurs a row so as it is pressed.
  const onClassMenuBlur = (event: React.FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget as Node | null;
    if (next && !event.currentTarget.contains(next) && next !== selectorRef.current) setShowClassDropdown(false);
  };

  const handleClassSelect = (classItem: (typeof sidebarClasses)[number]) => {
    closeClassMenu();
    releaseFocusHold();
    // Stay on this page when your role in the new class allows it, else go to that role's page.
    // The class you are already in needs neither (a preview of it goes on, so its own role
    // would not be the one the page follows).
    const next =
      classItem.id === selectedClass?.id ? null : pathAfterClassSwitch(location.pathname, classItem.my_role);
    // On a phone the drawer goes with the page.
    if (next) onMobileClose?.();
    // One transition for the class and the page. The router navigates in a transition, so a class
    // committed on its own would first show the old page with the new class (a detail page would
    // fetch its id in the wrong class) or meet the class route guard there.
    startTransition(() => {
      setSelectedClass(classItem);
      if (next) navigate(next);
    });
  };

  // A page with no class asks for the selector (NoClassSelected's "Choose a class"): open the class
  // menu, which holds the rail open, and focus its button. On a phone, AppView opens the drawer, and until
  // that has rendered the button is hidden and takes no focus: hence the effect.
  useEffect(() => {
    const openSelector = () => {
      setMenuTakesFocus(false);
      setShowClassDropdown(true);
      setSelectorAsked((n) => n + 1);
    };
    window.addEventListener(OPEN_CLASS_SELECTOR_EVENT, openSelector);
    return () => window.removeEventListener(OPEN_CLASS_SELECTOR_EVENT, openSelector);
  }, []);

  useLayoutEffect(() => {
    if (selectorAsked > 0) selectorRef.current?.focus();
  }, [selectorAsked]);

  // A press outside the sidebar lets go of the focus hold.
  useEffect(() => {
    const handlePressOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (sidebarRef.current && !sidebarRef.current.contains(target)) {
        setFocusHeld(false);
      }
    };

    document.addEventListener('mousedown', handlePressOutside);
    return () => document.removeEventListener('mousedown', handlePressOutside);
  }, [sidebarRef]);

  return (
    <div
      ref={sidebarRef}
      className={`sidebar${expanded ? ' expanded' : ''}${mobileOpen || mobileLeaving ? ' mobile-open' : ''}${mobileLeaving ? ' mobile-leaving' : ''}`}
      data-expanded={expanded}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      onFocus={handleFocus}
      onBlur={handleBlur}
    >
      {/* What the rail clips; the shadow, on the sidebar itself, falls outside it. */}
      <div className="sidebar-body">
        {/* Brand: the mascot stays put in the rail; the title fades in beside it once open */}
        <div className="sidebar-header">
          <div className="sidebar-brand">
            <img className="sidebar-brand__mark" src={mark} alt="" />
            <img className="sidebar-brand__wordmark" src={wordmark} alt="GrepThink" />
          </div>
        </div>

        {/* Class Selector: an icon tile in the rail, the class's name and its menu once open */}
        <div className="class-selector">
          <Popover
            open={showClassDropdown}
            onClose={closeClassMenu}
            padded={false}
            className="class-selector-menu"
            anchor={
              <button
                ref={selectorRef}
                className="class-selector-header"
                onClick={toggleClassMenu}
                aria-haspopup="menu"
                aria-expanded={showClassDropdown}
              >
                <GraduationCap size={18} className="class-selector-icon" />
                <span className="class-selector-title">
                  <span className="class-name">{selectedClass ? selectedClass.name : 'No class selected'}</span>
                  {showSchoolSwitcher && selectedClass?.institution && (
                    <span className="class-school">{selectedClass.institution.name}</span>
                  )}
                </span>
                <ChevronDown size={16} className={`class-selector-chevron${showClassDropdown ? ' rotated' : ''}`} />
              </button>
            }
          >
            {/* Popover keeps its panel to itself; this finds it. */}
            <div
              ref={(el) => {
                classMenuPanelRef.current = el?.parentElement ?? null;
              }}
            >
              {!classMenu || classMenu.classes.length === 0 ? (
                <div className="class-selector-empty">No active classes</div>
              ) : (
                <Menu
                ariaLabel="Classes"
                autoFocus={menuTakesFocus && 'checked'}
                onBlur={onClassMenuBlur}
                data-switches-class=""
              >
                  {classMenu.classes.map((classItem) => (
                    <MenuItem
                      key={classItem.id}
                      radio
                      checked={classMenu.selectedId === classItem.id}
                      onSelect={() => handleClassSelect(classItem)}
                    >
                      <span className="class-item-name">{classItem.name}</span>
                      <span className="class-item-code">{classItem.course_code}</span>
                      {classMenu.mixedRoles && (
                        <span className="class-item-role">{CLASS_ROLE_LABELS[classItem.my_role]}</span>
                      )}
                    </MenuItem>
                  ))}
                </Menu>
              )}
            </div>
          </Popover>
        </div>

        {/* Navigation: sections of category groups; a heading is a divider while the rail is closed */}
        <nav className="sidebar-nav">
          {sidebarConfig.map((section) => (
            <div key={section.id} className={`sidebar-section sidebar-section--${section.id}`}>
              {section.title && (
                <h3 className="section-title">
                  <span>{section.title}</span>
                </h3>
              )}
              {section.groups.map((group, index) => (
                <div key={group.title ?? index} className="sidebar-group">
                  {group.title && (
                    <h4 className="group-title">
                      <span>{group.title}</span>
                    </h4>
                  )}
                  <ul className="section-items">
                    {group.items.map((item) => {
                      // Another site (the class's task board): a real link, in a new tab, never lit.
                      if (item.external) {
                        return (
                          <li key={item.path}>
                            <a
                              className="sidebar-item"
                              href={item.path}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`${item.label} (opens in a new tab)`}
                              onClick={(event) => {
                                // Chrome focuses a clicked link and focuses it again when you come back
                                // to this tab, which would hold the rail open. Enter (detail 0) keeps it.
                                if (event.detail > 0) event.currentTarget.blur();
                                finishSelection();
                              }}
                            >
                              {React.createElement(item.icon, { size: 18 })}
                              <span className="sidebar-item__label">{item.label}</span>
                              <ExternalLink size={14} className="sidebar-item__external" aria-hidden />
                            </a>
                          </li>
                        );
                      }
                      const isActive = item.path === activePath;
                      return (
                        <li key={item.path}>
                          <button
                            className={`sidebar-item${isActive ? ' active' : ''}`}
                            onClick={() => handleNavigation(item.path)}
                            aria-current={isActive ? 'page' : undefined}
                          >
                            {React.createElement(item.icon, { size: 18 })}
                            <span className="sidebar-item__label">{item.label}</span>
                            {/* One count in two places, the icon's shoulder and the end of the row, of which the
                                rail shows one. A screen reader has the row's. */}
                            {item.path === '/app/messages' && (
                              <>
                                <UnreadBadge count={unreadTotal} className="sidebar-item__count sidebar-item__count--rail" aria-hidden="true" />
                                <UnreadBadge count={unreadTotal} className="sidebar-item__count sidebar-item__count--row" />
                              </>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          ))}
        </nav>
      </div>
    </div>
  );
};

export default Sidebar;
