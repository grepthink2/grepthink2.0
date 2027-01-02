import { buildBreadcrumbs, parentCrumb } from '../breadcrumbs';

const CLASS = 'CSE 115A';

describe('buildBreadcrumbs — scrum board', () => {
  it('appends a Scrum Board crumb with a link back to the project', () => {
    const crumbs = buildBreadcrumbs('/app/projects/p1/board', 'instructor', CLASS, {
      projectName: 'GrepThink 2.0',
    });
    expect(crumbs?.map((c) => c.label)).toEqual([
      CLASS,
      'Projects',
      'GrepThink 2.0',
      'Scrum Board',
    ]);
    expect(crumbs?.[2].path).toBe('/app/projects/p1');
    expect(crumbs?.[3].path).toBeUndefined();
  });

  it('uses the student parent crumb', () => {
    const crumbs = buildBreadcrumbs('/app/projects/p1/board', 'student', CLASS, null);
    expect(crumbs?.[1]).toEqual({ label: 'Browse Projects', path: '/app/browse-projects' });
    expect(crumbs?.[2].label).toBe('Project'); // no projectName in state
  });

  it('leaves the plain project route unchanged', () => {
    const crumbs = buildBreadcrumbs('/app/projects/p1', 'instructor', CLASS, {
      projectName: 'GrepThink 2.0',
    });
    expect(crumbs?.map((c) => c.label)).toEqual([CLASS, 'Projects', 'GrepThink 2.0']);
  });

  it('does not match a deeper path than /board', () => {
    const crumbs = buildBreadcrumbs('/app/projects/p1/board/extra', 'instructor', CLASS, null);
    expect(crumbs?.some((c) => c.label === 'Scrum Board')).toBe(false);
  });
});

describe('buildBreadcrumbs — TA pages and a student roster', () => {
  const labels = (path: string, role: string) => buildBreadcrumbs(path, role, CLASS, null)?.map((c) => c.label);

  it.each(['instructor', 'student'])('names TA Meetings for a class %s', (role) => {
    expect(labels('/app/ta-meetings', role)).toEqual([CLASS, 'TA Meetings']);
  });

  it.each(['instructor', 'student'])('names what students read before a review for a class %s', (role) => {
    expect(labels('/app/review-guide', role)).toEqual([CLASS, 'How you’ll be reviewed']);
  });

  it.each(['instructor', 'student'])('names Final Reviews, and a review under it, for a class %s', (role) => {
    expect(labels('/app/ta-review/final-reviews', role)).toEqual([CLASS, 'Final Reviews']);
    const detail = buildBreadcrumbs('/app/ta-review/final-reviews/p1', role, CLASS, null);
    expect(detail?.slice(1)).toEqual([
      { label: 'Final Reviews', path: '/app/ta-review/final-reviews' },
      { label: 'Final Review' },
    ]);
  });

  it('names the TSRs page with or without an open TSR', () => {
    expect(labels('/app/ta-review', 'student')).toEqual([CLASS, 'TSRs']);
    expect(labels('/app/ta-review/a1', 'student')).toEqual([CLASS, 'TSRs']);
  });

  it('names the Roster for a student as it does for the instructor', () => {
    expect(labels('/app/roster', 'student')).toEqual([CLASS, 'Roster']);
    expect(labels('/app/roster', 'instructor')).toEqual([CLASS, 'Roster']);
  });
});

describe('buildBreadcrumbs — a project document', () => {
  it('sits under the board’s Documents tab, with a link back to it and to the project', () => {
    const crumbs = buildBreadcrumbs('/app/projects/p1/documents/d1', 'instructor', CLASS, {
      projectName: 'Trailhead',
      documentTitle: 'Sprint 2 report',
    });
    expect(crumbs).toEqual([
      { label: CLASS, path: '/app/dashboard' },
      { label: 'Projects', path: '/app/projects' },
      { label: 'Trailhead', path: '/app/projects/p1' },
      { label: 'Documents', path: '/app/projects/p1/board?view=documents' },
      { label: 'Sprint 2 report' },
    ]);
  });

  it('names the project and the document plainly when the link carried no names', () => {
    const crumbs = buildBreadcrumbs('/app/projects/p1/documents/d1', 'student', CLASS, null);
    expect(crumbs?.map((c) => c.label)).toEqual([CLASS, 'Browse Projects', 'Project', 'Documents', 'Document']);
  });
});

describe('buildBreadcrumbs — the form builder', () => {
  it('sits under Final Reviews for the class’s review form', () => {
    expect(buildBreadcrumbs('/app/forms/review', 'instructor', CLASS, null)?.slice(1)).toEqual([
      { label: 'Final Reviews', path: '/app/ta-review/final-reviews' }, { label: 'Review form' },
    ]);
  });

  it('sits under Projects for the class’s description template', () => {
    expect(buildBreadcrumbs('/app/forms/project', 'instructor', CLASS, null)?.slice(1)).toEqual([
      { label: 'Projects', path: '/app/projects' }, { label: 'Description template' },
    ]);
  });

  it('sits under Modules and its assignment, named when the link carried its name', () => {
    const labels = (state: { assignmentName: string } | null) =>
      buildBreadcrumbs('/app/forms/assignment/a1', 'instructor', CLASS, state)?.slice(1).map((c) => c.label);
    expect(labels({ assignmentName: 'Sponsor check-in' })).toEqual(['Modules', 'Sponsor check-in', 'Form']);
    expect(labels(null)).toEqual(['Modules', 'Assignment', 'Form']);
  });
});

describe('buildBreadcrumbs — a custom form’s responses', () => {
  it('sits under Modules, named when the link carried its name', () => {
    const crumbs = (state: { assignmentName: string } | null) =>
      buildBreadcrumbs('/app/modules/custom/a1', 'instructor', CLASS, state)?.slice(1);
    expect(crumbs({ assignmentName: 'Sponsor check-in' })).toEqual([
      { label: 'Modules', path: '/app/modules' }, { label: 'Sponsor check-in' },
    ]);
    expect(crumbs(null)?.map((c) => c.label)).toEqual(['Modules', 'Form responses']);
  });
});

describe('parentCrumb', () => {
  const parentOf = (path: string, role = 'instructor') => parentCrumb(buildBreadcrumbs(path, role, CLASS, null));

  it('is the nearest crumb above the page that has a page of its own', () => {
    expect(parentOf('/app/staff-projects')).toEqual({ label: 'Projects', path: '/app/projects' });
    expect(parentOf('/app/projects/p1/board', 'student')).toEqual({ label: 'Project', path: '/app/projects/p1' });
    // The assignment's own crumb leads nowhere.
    expect(parentOf('/app/forms/assignment/a1')).toEqual({ label: 'Modules', path: '/app/modules' });
  });

  it('is never the class, and nothing on a page without a breadcrumb', () => {
    expect(parentOf('/app/dashboard')).toBeNull();
    expect(parentOf('/app/roster')).toBeNull();
    expect(parentOf('/app/roster', 'student')).toBeNull();
    expect(parentOf('/app/home')).toBeNull();
  });
});
