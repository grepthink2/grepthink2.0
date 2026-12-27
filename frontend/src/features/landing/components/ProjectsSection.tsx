import { lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import { ErrorBoundary } from '@components/ErrorBoundary/ErrorBoundary';
import { useInView } from '../hooks/useInView';
import { SECTION_IDS } from '../landing.config';
import './arrival.scss';
import './ProjectsSection.scss';

const ProjectsCards = lazy(() => import('./ProjectsCards'));

/**
 * What teams built for sponsors, the page's last section. The cards arrive in their own chunk, into room
 * kept for them; if that chunk cannot load, the room goes too, and the words and both actions stay.
 */
export default function ProjectsSection() {
  const [ref, { seen }] = useInView<HTMLElement>();
  return (
    <section
      id={SECTION_IDS.projects}
      ref={ref}
      className={`projects-section${seen ? ' is-seen' : ''}`}
      aria-labelledby="projects-section-title"
    >
      <div className="projects-section__inner arrives">
        <p className="projects-section__eyebrow">Project showcase</p>
        <h2 id="projects-section-title" className="projects-section__title">
          What teams built <span className="projects-section__accent">for their sponsors</span>
        </h2>
        <p className="projects-section__lead">
          Companies bring real problems to UC Santa Cruz&apos;s CSE 115 series, and student teams ship working software
          for them.
        </p>
        <ErrorBoundary fallback={null}>
          <div className="projects-section__cards">
            <Suspense fallback={null}>
              <ProjectsCards />
            </Suspense>
          </div>
        </ErrorBoundary>
        <div className="projects-section__actions">
          <Link to="/projects" className="projects-section__primary">
            See all projects
          </Link>
          <Link to="/contact" className="projects-section__secondary">
            Sponsor a project <span aria-hidden="true">→</span>
          </Link>
        </div>
        <p className="projects-section__note">Company names belong to their owners.</p>
      </div>
    </section>
  );
}
