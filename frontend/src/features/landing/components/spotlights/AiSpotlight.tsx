import { Bot, GitCompareArrows, Lightbulb, SlidersHorizontal, UserCheck } from 'lucide-react';
import { BAND_BADGES, SECTION_IDS } from '../../landing.config';
import AiScene from '../scenes/AiScene';
import Spotlight, { type SpotlightPoint } from './Spotlight';

const POINTS: SpotlightPoint[] = [
  { icon: UserCheck, text: 'A named student will answer for every task, whoever typed it' },
  { icon: Bot, text: 'Where an agent helped will be shown as a fact about the work, never as a score' },
  { icon: GitCompareArrows, text: 'Reviews will ask about the gap between what was planned and what shipped' },
  { icon: SlidersHorizontal, text: "The instructor will set the class's AI policy, and it will switch features on or off" },
  { icon: Lightbulb, text: 'The Project assistant will propose, with its evidence, and a person will decide' },
];

/** Where GrepThink is going with AI. None of it is built: every point is in the future tense. */
export default function AiSpotlight() {
  return (
    <Spotlight
      id={SECTION_IDS.ai}
      label="Building with AI"
      badge={BAND_BADGES.ai}
      title="Prompting and praying is"
      accent="not a process"
      lead="GrepThink has no chatbot, on purpose. Students bring their own agents, and the plan, the record and the answer for the work stay with the team. Next, a team will set up its project with a stack, a working agreement and a workflow, and the board will hold the work to them."
      points={POINTS}
      stageClassName="ai-stage"
      textSide="right"
      tone="tinted"
      stage="preview"
      cta={{ label: 'Want early access? Get in touch', to: '/contact' }}
    >
      <AiScene />
    </Spotlight>
  );
}
