import React, { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useForceLightTheme } from '@/lib/theme';
import Header from './components/Header';
import Hero from './components/Hero';
import ObserveSpotlight from './components/spotlights/ObserveSpotlight';
import AccountSpotlight from './components/spotlights/AccountSpotlight';
import BuildSpotlight from './components/spotlights/BuildSpotlight';
import AiSpotlight from './components/spotlights/AiSpotlight';
import CourseBand from './components/CourseBand';
import ProjectsSection from './components/ProjectsSection';
import Footer from './components/Footer';
import { scrollToSection } from './sectionScroll';
import './LandingPage.scss';

const LandingPage: React.FC = () => {
  useForceLightTheme();
  const { hash, key } = useLocation();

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
        <ObserveSpotlight />
        <AccountSpotlight />
        <BuildSpotlight />
        <AiSpotlight />
        <CourseBand />
        <ProjectsSection />
      </main>
      <Footer />
    </div>
  );
};

export default LandingPage;
