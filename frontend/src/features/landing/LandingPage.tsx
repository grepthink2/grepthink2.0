import React, { lazy, Suspense, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { ErrorBoundary } from '@components/ErrorBoundary/ErrorBoundary';
import { useForceLightTheme } from '@/lib/theme';
import Header from './components/Header';
import Hero from './components/Hero';
import Trio from './components/spotlights/Trio';
import AiSpotlight from './components/spotlights/AiSpotlight';
import CourseBand from './components/CourseBand';
import ProjectsSection from './components/ProjectsSection';
import Footer from './components/Footer';
import { SECTIONS } from './landing.config';
import { useMediaQuery } from './scroll/useMediaQuery';
import { useSectionScroll } from './scroll/useSectionScroll';
import { scrollToSection } from './sectionScroll';
import './LandingPage.scss';

// A chunk of its own: only some windows show it, and until it is there the browser draws its own bar.
const ScrollBar = lazy(() => import('./components/ScrollBar'));

/** Where the page draws its own scrollbar: a window past a phone's width, with a mouse or trackpad, in the page's colours. */
const OWN_BAR = '(min-width: 768px) and (hover: hover) and (pointer: fine) and (forced-colors: none)';

const IDS = SECTIONS.map(({ id }) => id);

const LandingPage: React.FC = () => {
  useForceLightTheme();
  const { hash, key } = useLocation();
  // Phones have no pinned stage, so nothing there asks where the reader is and nothing listens.
  const tracked = useMediaQuery('(min-width: 768px)');
  const ownBar = useMediaQuery(OWN_BAR);
  const { current } = useSectionScroll(IDS, { enabled: tracked });

  // React Router doesn't scroll to hashes. This covers arriving with one (a reload, or a
  // SectionLink followed from another page or to another band); a click on the link the page
  // is already at never reaches the router, so SectionLink scrolls for that case itself.
  useEffect(() => {
    if (hash) scrollToSection(decodeURIComponent(hash.slice(1)));
  }, [hash, key]);

  return (
    <div className="landing" data-theme="light">
      <Header />
      <main>
        <Hero />
        {/* Observe, Account and Build are the page's second, third and fourth sections. */}
        <Trio current={Math.min(Math.max(current - 1, 0), 2) as 0 | 1 | 2} />
        <AiSpotlight />
        <CourseBand />
        <ProjectsSection />
      </main>
      <Footer />
      {ownBar && (
        <ErrorBoundary fallback={null}>
          <Suspense fallback={null}>
            <ScrollBar />
          </Suspense>
        </ErrorBoundary>
      )}
    </div>
  );
};

export default LandingPage;
