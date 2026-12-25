import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import logo from '@assets/grepthink l logo.svg?url';
import SectionLink from './SectionLink';
import HeaderMenu from './HeaderMenu';
import WhatsNewTab from './WhatsNewTab';
import { SECTION_IDS } from '../landing.config';
import './Header.scss';

/**
 * Public landing header.
 *
 * Starts as a full-width dark bar pinned to the top of the page and, once the
 * user scrolls past `SCROLL_THRESHOLD`, collapses into a centered floating
 * pill. The morph is pure CSS (driven by the `--scrolled` modifier); this
 * component only owns the scroll-state boolean. On the landing page, DotField
 * takes the morph over where the hero's dots become the pill: it draws the
 * header it is given through `ref`. The "What's new" tab sits between Projects
 * and Contact, in both states. At 700px and below, Product, Projects,
 * What's new and Contact move into HeaderMenu.
 */
export const SCROLL_THRESHOLD = 64;

const Header: React.FC<{ ref?: React.Ref<HTMLElement> }> = ({ ref }) => {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    let frame = 0;
    const onScroll = () => {
      // Coalesce scroll events into a single rAF read to avoid layout thrash.
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        setScrolled(window.scrollY > SCROLL_THRESHOLD);
        frame = 0;
      });
    };

    onScroll(); // sync initial state (e.g. on reload mid-page)
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <header ref={ref} className={`landing-header ${scrolled ? 'landing-header--scrolled' : ''}`}>
      <div className="landing-header__inner">
        <Link to="/" className="landing-header__logo" aria-label="grepthink home">
          <img src={logo} alt="grepthink" />
        </Link>

        <nav className="landing-header__nav" aria-label="Primary">
          <SectionLink sectionId={SECTION_IDS.observe} className="landing-header__link">
            Product
          </SectionLink>
          <Link to="/projects" className="landing-header__link">
            Projects
          </Link>
          <WhatsNewTab />
          <Link to="/contact" className="landing-header__link">
            Contact
          </Link>
          <Link to="/login" className="landing-header__btn landing-header__btn--ghost">
            Sign in
          </Link>
          <Link to="/select" className="landing-header__btn landing-header__btn--primary">
            Get started
          </Link>
          <HeaderMenu />
        </nav>
      </div>
    </header>
  );
};

export default Header;
