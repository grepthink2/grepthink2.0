import React from 'react';
import { Link } from 'react-router';
import logo from '@assets/grepthink l logo.svg?url';
import SectionLink from './SectionLink';
import { SECTION_IDS } from '../landing.config';
import './Footer.scss';

/** Read once, when the page loads: a footer year needs no ticking clock. */
const YEAR = new Date().getFullYear();

const Footer: React.FC = () => {
  return (
    <footer className="landing-footer">
      <span className="landing-footer__sheet" aria-hidden="true" />
      <div className="landing-footer__inner">
        <div className="landing-footer__brand">
          <img src={logo} alt="grepthink" className="landing-footer__logo" />
          <p className="landing-footer__tagline">Think in teams.</p>
        </div>

        <nav className="landing-footer__links" aria-label="Footer">
          <div className="landing-footer__col">
            <span className="landing-footer__col-title">Product</span>
            <Link to="/select">Get started</Link>
            <SectionLink sectionId={SECTION_IDS.observe}>Team visibility</SectionLink>
            <SectionLink sectionId={SECTION_IDS.account}>Accountability</SectionLink>
            <SectionLink sectionId={SECTION_IDS.build}>Agents and workflow</SectionLink>
            <SectionLink sectionId={SECTION_IDS.ai}>Building with AI</SectionLink>
            <SectionLink sectionId={SECTION_IDS.course}>Running a course</SectionLink>
            <Link to="/projects">Projects</Link>
          </div>
          <div className="landing-footer__col">
            <span className="landing-footer__col-title">Account</span>
            <Link to="/login">Sign in</Link>
            <Link to="/select">Create account</Link>
          </div>
          <div className="landing-footer__col">
            <span className="landing-footer__col-title">Company</span>
            <Link to="/contact">Contact</Link>
          </div>
        </nav>
      </div>

      <div className="landing-footer__bar">
        <span>© {YEAR} grepthink</span>
      </div>
    </footer>
  );
};

export default Footer;
