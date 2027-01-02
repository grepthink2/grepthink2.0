import { Button } from '@components/Button/Button';
import { Toggle } from '@components/Toggle/Toggle';
import { isQuestion } from '../../model/blocks';
import { FIXED_SCORES } from '../../model/fixedScores';
import { ROLE_LABEL } from '../../model/labels';
import { asked, load, studentsRead } from '../../model/load';
import type { Block, FormUse, Team } from '../../model/types';
import { plural } from '../../model/words';
import type { FilledInBy } from '../../hooks/useFormDraft';
import { studentsLine } from './facts';
import { TeamPicker } from './TeamPicker';

export interface FormFactsProps {
  use: FormUse;
  form: { published: boolean; teamPageOn: boolean; filledInBy: FilledInBy | null };
  blocks: Block[];
  team: Team | null;
  teams: Team[];
  /** The class's teams could not be read. */
  teamsFailed?: boolean;
  onTeam: (id: string) => void;
  onTeamPage: (on: boolean) => void;
  onSeeStudents: () => void;
}

/** What stands beside a description template: how much it asks. It has no team, and nobody's answers. */
function PromptCount({ blocks }: { blocks: Block[] }) {
  const prompts = blocks.filter(isQuestion);
  const required = prompts.filter((b) => b.required).length;
  return (
    <div className="fb-side">
      <div>
        <span className="fb-label">Asked of each project</span>
        <p className="fb-load">{plural(prompts.length, 'prompt')}{required ? `, ${required} required` : ''}</p>
      </div>
      <p className="fb-hint">↑ and ↓ go from block to block.</p>
    </div>
  );
}

/** What the form asks of whom, counted for one team, and what students can read of it. */
export function FormFacts({ use, form, blocks, team, teams, teamsFailed = false, onTeam, onTeamPage, onSeeStudents }: FormFactsProps) {
  if (use === 'project_description') return <PromptCount blocks={blocks} />;
  const read = studentsRead(blocks).length;
  const members = team?.members.length ?? 0;
  const byTeam = form.filledInBy === 'team';
  return (
    <div className="fb-side">
      <div>
        <span className="fb-label">Shown with</span>
        <TeamPicker label="Team shown in the form" team={team} teams={teams} onTeam={onTeam} />
        {teamsFailed ? <p className="fb-hint">The class’s teams could not be loaded.</p> : null}
      </div>
      {use === 'final_review' ? (
        <>
          {team ? (
            <div>
              <span className="fb-label">Asked of each, for {team.name}</span>
              <dl className="fb-load">
                {load([...FIXED_SCORES, ...blocks], members).map((l) => (
                  <div key={l.role}><dt>{ROLE_LABEL[l.role]}</dt>{' '}<dd>{plural(l.answers, 'answer')}</dd></div>
                ))}
              </dl>
            </div>
          ) : null}
          <div>
            <span className="fb-label">For students</span>
            <Toggle label="Show to students" checked={form.teamPageOn} onChange={(e) => onTeamPage(e.target.checked)} />
            <p className="fb-hint">{studentsLine({ on: form.teamPageOn, published: form.published, read })}</p>
            {read ? <Button size="sm" variant="ghost" onClick={onSeeStudents}>See their page</Button> : null}
          </div>
        </>
      ) : null}
      {use === 'assignment' && team ? (
        <div>
          <span className="fb-label">Asked of {byTeam ? 'each team, for' : 'each student, on'} {team.name}</span>
          <p className="fb-load">{plural(asked(blocks, byTeam ? members : members - 1), 'answer')}</p>
        </div>
      ) : null}
      <p className="fb-hint">↑ and ↓ go from block to block.</p>
    </div>
  );
}
