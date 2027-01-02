import type { ApiProjectTemplate } from '@/lib/api';

const prompt = (id: string, question: string, placeholder: string, kind: 'long_answer' | 'short_answer' = 'long_answer') =>
  ({ id, kind, question, placeholder, guidelines_md: '', required: false });

/** What a class with no template of its own asks, as the server sends it (backend/app/forms/templates.py). */
export const GREPTHINKS: ApiProjectTemplate = {
  version: null,
  title: 'Project description',
  blocks: [
    { id: 's-overview', kind: 'section', title: 'Project Overview', intro_md: 'A concise summary of the problem, goals, scope, and tools behind this project.' },
    prompt('d-problem', 'Problem Statement', 'What problem are you solving?'),
    prompt('d-goals', 'Project Goals', 'What should the project achieve?'),
    prompt('d-scope', 'Scope of Work', "What you'll be working on"),
    prompt('d-stack', 'Tech Stack', 'e.g., React, Node.js, PostgreSQL', 'short_answer'),
  ],
};
