import React, { useRef } from 'react';
import { Smile, Meh, Frown, ChevronRight, Eye } from 'lucide-react';
import { CountBadge } from '@/components/CountBadge/CountBadge';
import { EmptyState } from '@/components/EmptyState/EmptyState';
import { useStagger } from '@/components/hooks/useStagger';
import { Table, type TableColumn } from '@/components/Table/Table';
import { useTableSort, type SortAccessors } from '@/components/Table/useTableSort';
import './ProjectList.scss';

export type ProjectSentiment = 'positive' | 'neutral' | 'negative';

export interface UiProject {
  id: string;
  name: string;
  students: number;
  poName: string;
  poEmail: string;
  smName: string;
  smEmail: string;
  sentiment: ProjectSentiment;
}

interface ProjectListProps {
  projects: UiProject[];
  loading: boolean;
  error: string | null;
  onProjectClick?: (project: UiProject) => void;
  /** When provided, renders a per-row "preview as a member of this project" action. */
  onPreviewMember?: (project: UiProject) => void;
}

const SENTIMENT_LABEL: Record<ProjectSentiment, string> = {
  positive: 'Positive',
  neutral: 'Neutral',
  negative: 'Negative',
};

const SENTIMENT_ICON: Record<ProjectSentiment, typeof Smile> = {
  positive: Smile,
  neutral: Meh,
  negative: Frown,
};

type ProjectSortKey = 'name' | 'students' | 'poName' | 'smName' | 'sentiment';

const SORT_ACCESSORS: SortAccessors<UiProject, ProjectSortKey> = {
  name: (p) => p.name,
  students: (p) => p.students,
  poName: (p) => p.poName,
  smName: (p) => p.smName,
  sentiment: (p) => SENTIMENT_LABEL[p.sentiment],
};

// A profile with no name comes back with its address as the name: show the address once, as the link.
const renderPersonName = (name: string, email: string) =>
  name === email ? null : <div className="projects-table__person-name">{name}</div>;

const renderPerson = (name: string, email: string) => (
  <div className="projects-table__person-cell">
    {renderPersonName(name, email)}
    {email ? (
      <a className="projects-table__person-email" href={`mailto:${email}`}>{email}</a>
    ) : (
      <span className="projects-table__person-email">—</span>
    )}
  </div>
);

const renderSentiment = (sentiment: ProjectSentiment) => {
  const Icon = SENTIMENT_ICON[sentiment];
  return (
    <span className={`projects-table__sentiment projects-table__sentiment--${sentiment}`}>
      <Icon size={14} aria-hidden="true" />
      <span>{SENTIMENT_LABEL[sentiment]}</span>
    </span>
  );
};

const ProjectList: React.FC<ProjectListProps> = ({ projects, loading, error, onProjectClick, onPreviewMember }) => {
  const { sortedRows: sortedProjects, sort, toggleSort } = useTableSort<UiProject, ProjectSortKey>(
    projects,
    SORT_ACCESSORS,
    { key: 'name', direction: 'asc' },
  );

  const openProject = (project: UiProject) => onProjectClick?.(project);

  const columns: TableColumn<UiProject>[] = [
    { key: 'name', label: 'Name', sortable: true, render: (p) => p.name },
    { key: 'students', label: 'Team Size', sortable: true, render: (p) => p.students },
    { key: 'poName', label: 'PO', sortable: true, render: (p) => renderPerson(p.poName, p.poEmail) },
    { key: 'smName', label: 'SM', sortable: true, render: (p) => renderPerson(p.smName, p.smEmail) },
    { key: 'sentiment', label: 'Sentiment', sortable: true, render: (p) => renderSentiment(p.sentiment) },
    {
      key: 'actions',
      label: <span className="projects-table__hidden-label">Actions</span>,
      className: 'projects-table__arrow-cell',
      render: (p) => (
        <>
          {onPreviewMember && (
            <button
              type="button"
              className="projects-table__preview-btn"
              title="Preview as a member of this project"
              aria-label={`Preview ${p.name} as a member`}
              onClick={() => onPreviewMember(p)}
            >
              <Eye size={15} aria-hidden="true" />
            </button>
          )}
          <ChevronRight size={16} aria-hidden="true" />
        </>
      ),
    },
  ];

  const header = (
    <div className="project-list__header">
      <h2 className="project-list__title">Project Count</h2>
      {!loading && !error && <CountBadge count={projects.length} max={9999} />}
    </div>
  );

  const showCards = !loading && !error && projects.length > 0;

  // The class's projects arrive once: as rows, or as cards on a phone. A sort is not an arrival.
  const tableRef = useRef<HTMLDivElement>(null);
  const cardsRef = useRef<HTMLUListElement>(null);
  useStagger(tableRef, showCards, { items: 'tbody > tr' });
  useStagger(cardsRef, showCards);

  // The error and the empty list sit in the card, outside the table, so they centre and wrap at
  // the card's width rather than across the table's wider columns.
  let body: React.ReactNode;
  if (!loading && error) {
    body = (
      <div role="alert">
        <EmptyState variant="card" title={`Error loading projects: ${error}`} titleAs="p" />
      </div>
    );
  } else if (!loading && projects.length === 0) {
    body = <EmptyState variant="card" title="No projects yet." titleAs="p" />;
  } else {
    body = (
      <Table
        ref={tableRef}
        className="project-list__table"
        caption="Projects"
        columns={columns}
        rows={sortedProjects}
        loading={loading}
        skeletonRows={8}
        sort={{ key: sort.key, dir: sort.direction }}
        onSort={(next) => toggleSort(next.key as ProjectSortKey)}
        onRowClick={openProject}
      />
    );
  }

  return (
    <div className={`project-list${showCards ? ' project-list--has-cards' : ''}`}>
      {header}

      <div className="project-list__card">{body}</div>

      {/* Phones: one card per project. Its name is the button that opens it, and stretches over the card. */}
      {showCards && (
        <ul ref={cardsRef} className="projects-table__mobile-cards" aria-label="Projects">
          {sortedProjects.map((project) => (
            <li key={`mobile-${project.id}`} className="projects-table__mobile-card">
              <div className="projects-table__mobile-card-top">
                <button
                  type="button"
                  className="projects-table__mobile-name"
                  onClick={() => openProject(project)}
                >
                  {project.name}
                </button>
                <ChevronRight size={16} className="projects-table__mobile-arrow" aria-hidden="true" />
              </div>
              <div className="projects-table__mobile-card-meta">
                <span className="projects-table__mobile-team">Team: {project.students}</span>
                {renderSentiment(project.sentiment)}
              </div>
              <div className="projects-table__person-cell">
                {renderPersonName(project.poName, project.poEmail)}
                {project.poEmail ? (
                  <a className="projects-table__person-email" href={`mailto:${project.poEmail}`}>
                    {project.poEmail}
                  </a>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default ProjectList;
