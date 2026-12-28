import React, { useId, useMemo, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Select } from '@components/Select/Select';
import { TabPanel, Tabs } from '@components/Tabs/Tabs';
import { useStagger } from '@/components/hooks/useStagger';
import { lazyModal } from '@/lib/lazyModal';
import { useForceLightTheme } from '@/lib/theme';
import ClosingBand from '../components/ClosingBand';
import Footer from '../components/Footer';
import Header from '../components/Header';
import { mediaMatches } from '../scroll/useMediaQuery';
import { DEFAULT_INSTITUTION, findProject, INSTITUTIONS, projectsFor, type ProjectKind } from './showcase.config';
import ShowcaseCard from './ShowcaseCard';
import { listPath, projectPath } from './showcasePaths';
import './ShowcasePage.scss';

const ProjectDialog = lazyModal(() => import('./ProjectDialog'), (p) => p.open);

const KINDS: { value: ProjectKind; label: string }[] = [
  { value: 'sponsored', label: 'Sponsored projects' },
  { value: 'student', label: 'Student projects' },
];

const INSTITUTION_OPTIONS = INSTITUTIONS.map(({ id, name }) => ({ value: id, label: name }));

/**
 * The public project showcase, at /projects and /projects/:slug. The URL holds the state: `?tab=student`
 * picks the Student tab, and a slug opens that project's dialog over the tab it belongs to.
 */
const ShowcasePage: React.FC = () => {
  useForceLightTheme();
  const { slug } = useParams();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const idBase = useId();
  const [institution, setInstitution] = useState(DEFAULT_INSTITUTION);

  const project = slug ? findProject(slug) : undefined;
  // The last project opened stays in the dialog while it closes, when the URL no longer names one.
  const [shown, setShown] = useState(project);
  if (project && project !== shown) setShown(project);

  // The cards come with the page, with nothing to wait for, so its first commit is what they arrive after. Once: not on
  // a change of tab. Under reduced motion they are simply there, as everything on the public pages is.
  const [listsBox, setListsBox] = useState<HTMLDivElement | null>(null);
  const [still] = useState(() => mediaMatches('(prefers-reduced-motion: reduce)') ?? false);
  useStagger(useMemo(() => ({ current: listsBox }), [listsBox]), still || listsBox !== null, { items: '.showcase__grid > li' });

  if (slug && !project) return <Navigate to="/projects" replace />;

  const kind: ProjectKind = project?.kind ?? (searchParams.get('tab') === 'student' ? 'student' : 'sponsored');

  const closeDialog = () => {
    // A second press during the close animation must not go back another entry.
    if (!project) return;
    if ((location.state as { fromList?: boolean } | null)?.fromList) navigate(-1);
    else navigate(listPath(project.kind), { replace: true });
  };

  const lists = KINDS.map(({ value, label }) => ({ value, label, projects: projectsFor(institution, value) }));

  return (
    <div className="showcase" data-theme="light">
      <Header />

      <main>
        <section className="showcase__intro">
          <span className="showcase__eyebrow">Project showcase</span>
          <h1 className="showcase__title">
            Built by UC Santa Cruz students. <span className="showcase__title-accent">Shipped for real teams.</span>
          </h1>
          <p className="showcase__lead">
            Every year, companies bring real problems to UC Santa Cruz's CSE 115 software engineering series, and
            student teams ship working software for them. Today's teams plan and build with AI agents from the first
            sprint.
          </p>
        </section>

        <div className="showcase__gallery">
          <div className="showcase__controls">
            <Tabs
              className="showcase__tabs"
              ariaLabel="Project type"
              idBase={idBase}
              tabs={lists.map(({ value, label, projects }) => ({ value, label, count: projects.length }))}
              value={kind}
              onChange={(next) => navigate(listPath(next))}
            />
            <Select
              className="showcase__institution"
              label="Institution"
              hideLabel
              compact
              options={INSTITUTION_OPTIONS}
              value={institution}
              onChange={(e) => setInstitution(e.target.value)}
            />
          </div>

          <div ref={setListsBox}>
            {lists.map(({ value, projects }) => (
              <TabPanel key={value} value={value} idBase={idBase} active={value === kind} focusable={projects.length === 0}>
                {projects.length === 0 ? (
                  <p className="showcase__empty">No projects here yet.</p>
                ) : (
                  <ul className="showcase__grid">
                    {projects.map((p) => (
                      <li key={p.slug}>
                        <ShowcaseCard project={p} to={projectPath(p.slug)} />
                      </li>
                    ))}
                  </ul>
                )}
              </TabPanel>
            ))}
          </div>
        </div>

        <ClosingBand
          title="Bring a project to CSE 115"
          text="Tell us about a problem your team wants solved, and we'll take it from there."
          primary={{ to: '/contact', label: 'Sponsor a project' }}
          secondary={null}
        />

        <p className="showcase__note">
          Projects shown here were built by UC Santa Cruz students in the CSE 115 series. Sponsored projects ran
          through the Baskin Engineering Corporate Sponsored Senior Projects Program. Company names belong to their
          owners.
        </p>
      </main>

      <Footer />

      {shown && <ProjectDialog project={shown} open={Boolean(project)} onClose={closeDialog} />}
    </div>
  );
};

export default ShowcasePage;
