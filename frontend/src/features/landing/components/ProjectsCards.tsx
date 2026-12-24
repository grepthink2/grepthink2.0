import { FEATURED_PROJECT_SLUGS } from '../landing.config';
import { findProject } from '../showcase/showcase.config';
import ShowcaseCard from '../showcase/ShowcaseCard';
import { projectPath } from '../showcase/showcasePaths';

/**
 * The featured projects' cards. A chunk of its own, because it reads the showcase's records: import it
 * with lazy(). A slug that matches no project is skipped.
 */
export default function ProjectsCards({ slugs = FEATURED_PROJECT_SLUGS }: { slugs?: readonly string[] }) {
  return (
    <ul className="projects-section__grid">
      {slugs.map((slug) => {
        const project = findProject(slug);
        return project ? (
          <li key={slug}>
            <ShowcaseCard project={project} to={projectPath(slug)} titleAs="h3" showHighlight fromList={false} />
          </li>
        ) : null;
      })}
    </ul>
  );
}
