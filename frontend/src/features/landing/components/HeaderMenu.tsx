import { useCallback, useId, useRef, useState, type FocusEvent, type MouseEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Menu as MenuIcon, X } from 'lucide-react';
import { Menu, MenuItem } from '@/components/Menu/Menu';
import { NewDot } from '@/components/NewDot/NewDot';
import { Popover } from '@/components/Popover/Popover';
import { SwapLabel } from '@/components/SwapLabel/SwapLabel';
import { WhatsNewModal } from '@features/releases/components/WhatsNewModal';
import { preloadReleaseFeed } from '@features/releases/loadReleaseFeed';
import { openWhatsNew } from '@features/releases/seenStore';
import { useWhatsNew } from '@features/releases/useWhatsNew';
import { SECTION_IDS, sectionLink } from '../landing.config';
import { scrollToSection } from '../sectionScroll';

/**
 * At 700px and below, the landing header moves its text links into a menu at the end of the bar.
 * The menu holds Product, Projects, "What's new" and Contact, so Sign in and Get started
 * fit beside the logo. The panel wears the
 * pill's dark surface and hangs off the button, so it follows the bar into the pill.
 *
 * While a release is unread the button carries the dot and the "What's new" row a dot of its own, and both
 * are described as "New release notes"; their names never change. The keyboard is the Menu's: the arrow
 * keys, Home and End move, Enter picks. Esc or a pick closes the menu with focus back on the button, but
 * only when focus would otherwise be lost with it: after an outside press focus stays where the user put
 * it. Tabbing out closes the menu. "What's new" closes the menu first, so the modal's opener is the menu
 * button and focus returns there when it closes.
 */
export default function HeaderMenu() {
  const navigate = useNavigate();
  const { pathname, hash } = useLocation();
  const { unseen } = useWhatsNew();
  const [menuOpen, setMenuOpen] = useState(false);
  const [whatsNew, setWhatsNew] = useState<{ open: boolean; lastSeen: string | null }>({ open: false, lastSeen: null });
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const descriptionId = useId();

  // Every way out but Tab comes through here. Focus still in the menu (Esc, a pick) or already lost goes
  // back to the button first, since the rows unmount. Stable, so Popover does not re-attach its listeners.
  const close = useCallback(() => {
    const active = document.activeElement;
    const lost = !active || active === document.body || wrapRef.current?.contains(active);
    if (lost) buttonRef.current?.focus({ preventScroll: true });
    setMenuOpen(false);
  }, []);

  const pick = (action: () => void) => () => {
    close();
    action();
  };

  const toggle = () => {
    if (menuOpen) {
      close();
      return;
    }
    preloadReleaseFeed();
    setMenuOpen(true);
  };

  // While the menu is open, pressing the button leaves focus on the row (Chrome would move it to the
  // button, and the blur would close the menu before the click does).
  const onButtonMouseDown = (e: MouseEvent<HTMLButtonElement>) => {
    if (menuOpen) e.preventDefault();
  };

  // Tab and Shift+Tab out of the menu close it. Focus moving to nothing is no way out: Safari blurs a row
  // that way when it is pressed, and closing then would unmount it before its click.
  const onMenuBlur = (e: FocusEvent<HTMLDivElement>) => {
    const next = e.relatedTarget as Node | null;
    if (next && !e.currentTarget.contains(next)) setMenuOpen(false);
  };

  // As SectionLink: the router ignores a move to the address the page is already at, so scroll then.
  const goToProduct = () => {
    const id = SECTION_IDS.observe;
    if (pathname === '/' && hash === `#${id}`) scrollToSection(id);
    else navigate(sectionLink(id));
  };

  const openNotes = () => {
    const lastSeen = openWhatsNew();
    setWhatsNew({ open: true, lastSeen });
  };

  const Icon = menuOpen ? X : MenuIcon;
  const button = (
    <button
      ref={buttonRef}
      type="button"
      className="landing-header__menu-button"
      aria-label="Menu"
      aria-haspopup="menu"
      aria-expanded={menuOpen}
      aria-describedby={unseen ? descriptionId : undefined}
      onMouseDown={onButtonMouseDown}
      onClick={toggle}
    >
      <span className="landing-header__menu-icon">
        <SwapLabel name={menuOpen ? 'close' : 'menu'}>
          <Icon size={20} aria-hidden="true" />
          {unseen && !menuOpen && <NewDot ring />}
        </SwapLabel>
      </span>
    </button>
  );

  return (
    <div className="landing-header__menu" ref={wrapRef}>
      <Popover open={menuOpen} onClose={close} anchor={button} placement="bottom" align="end" padded={false}>
        <Menu ariaLabel="Site" autoFocus onClose={close} onBlur={onMenuBlur}>
          <MenuItem onSelect={pick(goToProduct)}>Product</MenuItem>
          <MenuItem onSelect={pick(() => navigate('/projects'))}>Projects</MenuItem>
          <MenuItem
            trailing={unseen ? <NewDot /> : undefined}
            aria-describedby={unseen ? descriptionId : undefined}
            onSelect={pick(openNotes)}
          >
            What&apos;s new
          </MenuItem>
          <MenuItem onSelect={pick(() => navigate('/contact'))}>Contact</MenuItem>
        </Menu>
      </Popover>
      {unseen && <span id={descriptionId} className="gt-visually-hidden">New release notes</span>}
      <WhatsNewModal
        open={whatsNew.open}
        onClose={() => setWhatsNew((current) => ({ ...current, open: false }))}
        tone="dark"
        lastSeen={whatsNew.lastSeen}
      />
    </div>
  );
}
