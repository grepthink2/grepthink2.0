import { CalendarCheck, Clock, PieChart, Star } from 'lucide-react';
import { BAND_BADGES, SECTION_IDS } from '../../landing.config';
import AccountScene from '../scenes/AccountScene';
import Spotlight, { type SpotlightLayout, type SpotlightPoint } from './Spotlight';

const POINTS: SpotlightPoint[] = [
  { icon: PieChart, text: 'A split of credit and written feedback for every teammate' },
  { icon: Clock, text: 'Late and edited-late marks, and a late window you set' },
  { icon: CalendarCheck, text: 'Attendance at the weekly TA meeting: present, late or absent' },
  { icon: Star, text: "Final review scores and notes from the team's two TAs" },
];

/** Who did what, and who can read it. */
export default function AccountSpotlight({ layout }: { layout?: SpotlightLayout }) {
  return (
    <Spotlight
      id={SECTION_IDS.account}
      label="Account"
      badge={BAND_BADGES.account}
      title="Who did what,"
      accent="on the record"
      lead="In each self-review a student divides the credit for the team's work between its members and writes what each teammate did well and could do better. Attendance, and each task's assignee and pull request, sit beside it."
      points={POINTS}
      stageClassName="account-stage"
      layout={layout}
      textSide="right"
      aside={{
        title: 'Kept with staff',
        text: "Students see their own submissions and their own attendance. What teammates wrote stays with the instructor and the team's TA.",
      }}
    >
      <AccountScene />
    </Spotlight>
  );
}
