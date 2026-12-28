import React from 'react';
import { Link } from 'react-router-dom';
import { FolderKanban, ArrowRight } from 'lucide-react';
import { Skeleton } from '@/components/Skeleton/Skeleton';
import './ProjectGrid.scss';

/** The people octicon, inline so it takes the member count's colour in either theme. */
const PeopleIcon: React.FC = () => (
  <svg
    className="project-grid__members-icon"
    width="20"
    height="20"
    viewBox="0 0 20 20"
    fill="none"
    aria-hidden="true"
  >
    <path
      d="M2.49991 6.87499C2.49982 6.14983 2.67999 5.43602 3.0242 4.79776C3.36841 4.1595 3.86588 3.61682 4.47185 3.21851C5.07783 2.8202 5.77331 2.57876 6.49574 2.51591C7.21817 2.45307 7.94489 2.57078 8.61055 2.85846C9.2762 3.14614 9.85991 3.59477 10.3092 4.164C10.7584 4.73323 11.0591 5.40521 11.1843 6.11949C11.3094 6.83377 11.255 7.56795 11.026 8.25601C10.7971 8.94406 10.4006 9.5644 9.87241 10.0612C10.8683 10.5447 11.733 11.2612 12.3931 12.1498C13.0533 13.0385 13.4896 14.0732 13.6649 15.1662C13.6842 15.2879 13.6793 15.4121 13.6506 15.5319C13.6219 15.6516 13.5698 15.7646 13.4975 15.8642C13.4251 15.9639 13.3338 16.0483 13.2288 16.1127C13.1238 16.177 13.0072 16.2201 12.8855 16.2394C12.7639 16.2587 12.6397 16.2538 12.5199 16.2251C12.4001 16.1963 12.2872 16.1443 12.1876 16.0719C12.0879 15.9996 12.0035 15.9083 11.9391 15.8033C11.8748 15.6983 11.8317 15.5816 11.8124 15.46C11.6249 14.2854 11.0248 13.2161 10.1199 12.4441C9.21492 11.6721 8.0644 11.2481 6.87491 11.2481C5.68543 11.2481 4.53491 11.6721 3.62995 12.4441C2.725 13.2161 2.1249 14.2854 1.93741 15.46C1.91804 15.5816 1.8749 15.6983 1.81046 15.8032C1.74602 15.9082 1.66153 15.9994 1.56182 16.0717C1.46212 16.1441 1.34914 16.196 1.22935 16.2247C1.10956 16.2533 0.9853 16.2581 0.863663 16.2387C0.742026 16.2194 0.625395 16.1762 0.52043 16.1118C0.415465 16.0473 0.324221 15.9629 0.251907 15.8631C0.179593 15.7634 0.127627 15.6505 0.0989737 15.5307C0.0703208 15.4109 0.065543 15.2866 0.0849129 15.165C0.259628 14.072 0.695656 13.0374 1.35593 12.149C2.01621 11.2607 2.88121 10.5449 3.87741 10.0625C3.44241 9.65333 3.09579 9.15944 2.85889 8.61126C2.62198 8.06307 2.49982 7.47218 2.49991 6.87499ZM13.7499 4.99999C14.4762 5.0005 15.1867 5.21182 15.7952 5.6083C16.4037 6.00478 16.884 6.56938 17.1778 7.23355C17.4717 7.89772 17.5664 8.63291 17.4505 9.34987C17.3346 10.0668 17.013 10.7347 16.5249 11.2725C17.2862 11.6496 17.9626 12.178 18.5128 12.8253C19.063 13.4727 19.4754 14.2254 19.7249 15.0375C19.7745 15.1951 19.7814 15.363 19.7451 15.5241C19.7088 15.6853 19.6305 15.834 19.5182 15.9551C19.4058 16.0762 19.2634 16.1654 19.1054 16.2137C18.9475 16.262 18.7795 16.2676 18.6187 16.23C18.4578 16.1928 18.3097 16.1138 18.1892 16.001C18.0687 15.8882 17.9801 15.7455 17.9324 15.5875C17.7081 14.8629 17.2997 14.2089 16.7472 13.6893C16.1947 13.1696 15.5169 12.8021 14.7799 12.6225C14.5752 12.5731 14.3931 12.4562 14.2629 12.2906C14.1328 12.1251 14.0621 11.9206 14.0624 11.71V11.27C14.0623 11.0954 14.1109 10.9243 14.2028 10.7759C14.2947 10.6275 14.4261 10.5077 14.5824 10.43C14.9614 10.2422 15.2657 9.93177 15.446 9.54917C15.6262 9.16658 15.6719 8.73427 15.5754 8.32247C15.479 7.91068 15.2462 7.54358 14.9148 7.2808C14.5834 7.01803 14.1729 6.87501 13.7499 6.87499C13.5013 6.87499 13.2628 6.77622 13.087 6.6004C12.9112 6.42459 12.8124 6.18613 12.8124 5.93749C12.8124 5.68885 12.9112 5.45039 13.087 5.27458C13.2628 5.09876 13.5013 4.99999 13.7499 4.99999ZM6.87491 4.37499C6.54199 4.36746 6.21092 4.42652 5.90113 4.5487C5.59135 4.67089 5.3091 4.85373 5.07095 5.08649C4.8328 5.31926 4.64355 5.59726 4.51432 5.90417C4.38509 6.21108 4.31848 6.54072 4.31839 6.87373C4.31831 7.20673 4.38476 7.5364 4.51384 7.84338C4.64291 8.15035 4.83202 8.42845 5.07005 8.66133C5.30808 8.89422 5.59025 9.0772 5.89997 9.19954C6.20969 9.32188 6.54074 9.3811 6.87366 9.37374C7.52687 9.3593 8.14846 9.08971 8.60538 8.62269C9.06229 8.15567 9.31823 7.52834 9.31839 6.87498C9.31856 6.22162 9.06293 5.59415 8.60625 5.1269C8.14956 4.65966 7.52811 4.38976 6.87491 4.37499Z"
      fill="currentColor"
    />
  </svg>
);

export interface ProjectGridItem {
  id: string;
  name: string;
  /** When absent, display as "~" until API returns member count */
  member_count?: number;
  team_size: number;
  status: 'open' | 'closed';
  image_url?: string;
}

interface ProjectGridProps {
  projects: ProjectGridItem[];
  /** Your teams — banner tag shows membership instead of recruitment status */
  memberProjects?: boolean;
  /** Reaches the grid, whose children are the cards. */
  ref?: React.Ref<HTMLDivElement>;
}

const ProjectGrid: React.FC<ProjectGridProps> = ({ projects, memberProjects = false, ref }) => (
  <div ref={ref} className="project-grid">
    {projects.map((project) => (
      <Link
        key={project.id}
        className="project-grid__card"
        to={`/app/projects/${project.id}`}
        state={{ projectName: project.name }}
      >
        <div className="project-grid__banner">
          <span
            className={
              memberProjects
                ? 'project-grid__tag project-grid__tag--member'
                : `project-grid__tag project-grid__tag--${project.status}`
            }
          >
            {memberProjects ? 'Your team' : project.status === 'open' ? 'Open to join' : 'Closed'}
          </span>
          {project.image_url ? (
            <img
              src={project.image_url}
              alt=""
              className="project-grid__logo"
            />
          ) : (
            <FolderKanban className="project-grid__banner-icon" size={36} strokeWidth={1.5} />
          )}
        </div>

        <div className="project-grid__content">
          <h3 className="project-grid__name">{project.name}</h3>
          <div className="project-grid__row">
            <div className="project-grid__members">
              <PeopleIcon />
              <span>{project.member_count != null ? project.member_count : '~'}/{project.team_size} members</span>
            </div>
            <span className="project-grid__see-all">
              View <ArrowRight size={16} />
            </span>
          </div>
        </div>
      </Link>
    ))}
  </div>
);

/** Placeholder grid shown while projects load — mirrors the card layout. */
export const ProjectGridSkeleton: React.FC<{ count?: number }> = ({ count = 6 }) => (
  <div className="project-grid" aria-busy="true">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="project-grid__card">
        <div className="project-grid__banner">
          <Skeleton circle height={64} />
        </div>
        <div className="project-grid__content">
          <Skeleton width="70%" height={16} />
          <div className="project-grid__row">
            <Skeleton width="50%" height={13} />
          </div>
        </div>
      </div>
    ))}
  </div>
);

export default ProjectGrid;
