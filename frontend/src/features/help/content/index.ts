import type { DrawnScene, Guide, HelpContent } from '../guideTypes';
import { sets } from './sets';

/** What each file in `guides/` exports: one guide, and the scenes its steps name. */
interface GuideFile {
  guide: Guide;
  scenes: Record<string, DrawnScene>;
}

const files = Object.values(import.meta.glob<GuideFile>('./guides/*.tsx', { eager: true }));

/** The Help Center's guides: every file in `guides/`, so that a new guide is a new file and changes no other. */
export const helpContent: HelpContent = {
  sets,
  guides: Object.fromEntries(files.map(({ guide }) => [guide.id, guide])),
  scenes: Object.assign({}, ...files.map(({ scenes }) => scenes)),
};
