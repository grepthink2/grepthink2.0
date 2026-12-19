import type { ProjectKind } from './showcase.config';

/** The list, on the tab for one kind of project. Sponsored is the default and needs no parameter. */
export const listPath = (kind: ProjectKind): string => (kind === 'student' ? '/projects?tab=student' : '/projects');

/** One project: the list with its dialog open. */
export const projectPath = (slug: string): string => `/projects/${slug}`;
