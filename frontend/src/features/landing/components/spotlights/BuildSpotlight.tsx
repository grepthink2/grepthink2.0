import { CalendarDays, FileText, GitPullRequest, Import } from 'lucide-react';
import { BAND_BADGES, SECTION_IDS } from '../../landing.config';
import BuildScene from '../scenes/BuildScene';
import Spotlight, { type SpotlightLayout, type SpotlightPoint } from './Spotlight';

const POINTS: SpotlightPoint[] = [
  { icon: Import, text: 'Bring a board in from another tool when a team starts, finished work included' },
  { icon: GitPullRequest, text: 'Pull requests on GitHub and git.ucsc.edu linked to tasks, with their state' },
  { icon: FileText, text: 'Sprint reports, release summaries and test reports drawn from the board' },
  { icon: CalendarDays, text: 'One schedule for meetings, reviews and deadlines, with a private calendar feed' },
];

/** What a team no longer does by hand. */
export default function BuildSpotlight({ layout }: { layout?: SpotlightLayout }) {
  return (
    <Spotlight
      id={SECTION_IDS.build}
      label="Build"
      badge={BAND_BADGES.build}
      title="Their own assistant"
      accent="fills the board"
      lead="A student connects their own Claude or ChatGPT to GrepThink. It reads the team's board, drafts sprints, stories and tasks from the team's plan, and adds them once the student approves. It only adds: it never edits, moves or deletes."
      points={POINTS}
      stageClassName="build-stage"
      layout={layout}
      textSide="left"
    >
      <BuildScene />
    </Spotlight>
  );
}
