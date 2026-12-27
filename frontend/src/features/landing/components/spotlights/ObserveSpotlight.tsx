import { BarChart3, ClipboardCheck, Eye, TrendingUp } from 'lucide-react';
import { BAND_BADGES, SECTION_IDS } from '../../landing.config';
import ObserveScene from '../scenes/ObserveScene';
import Spotlight, { type SpotlightLayout, type SpotlightPoint } from './Spotlight';

const POINTS: SpotlightPoint[] = [
  { icon: Eye, text: 'Read-only boards for the instructor and TAs' },
  { icon: TrendingUp, text: 'Burnup for each sprint and the whole project' },
  { icon: BarChart3, text: 'Progress and activity by team in Analytics, with CSV export' },
  { icon: ClipboardCheck, text: 'Who has handed in each self-review, team by team' },
];

/** What course staff can see. */
export default function ObserveSpotlight({ layout }: { layout?: SpotlightLayout }) {
  return (
    <Spotlight
      id={SECTION_IDS.observe}
      label="Observe"
      badge={BAND_BADGES.observe}
      title="Know where"
      accent="every team stands"
      lead="Open any team's board in your class. Each sprint has a burnup of scope against completed work, in points or hours, and every task shows who moved it last and when."
      points={POINTS}
      stageClassName="observe-stage"
      layout={layout}
      textSide="left"
    >
      <ObserveScene />
    </Spotlight>
  );
}
