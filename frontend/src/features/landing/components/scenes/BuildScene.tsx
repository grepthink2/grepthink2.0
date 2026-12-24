import { Check } from 'lucide-react';
import StageCard from '../spotlights/StageCard';
import StagePr from './StagePr';
import './BuildScene.scss';

/** A student's assistant filling the board, two linked pull requests and a sprint report, with sample data. */
export default function BuildScene() {
  return (
    <>
      <StageCard className="build-connector-card" order={0}>
        <div className="stage-card__head">
          <span className="stage-card__title">Your assistant</span>
        </div>
        <div className="build-chat">
          <p className="build-chat__line">Sprint 2: 3 stories, 9 tasks. Add them to the board?</p>
          <p className="build-chat__line build-chat__line--student">Approve</p>
          <p className="build-chat__added">
            <Check size={13} strokeWidth={3} />
            12 items added
          </p>
        </div>
      </StageCard>

      <StageCard className="build-pr-card" order={1}>
        <div className="build-pr">
          <span className="stage-key">GT-12</span>
          <StagePr label="#41" state="merged" />
          <span className="build-pr__title">Roster API</span>
          <span className="build-pr__host">GitHub</span>
        </div>
        <div className="build-pr">
          <span className="stage-key">GT-15</span>
          <StagePr label="!17" state="open" />
          <span className="build-pr__title">Invite flow copy</span>
          <span className="build-pr__host">git.ucsc.edu</span>
        </div>
      </StageCard>

      <StageCard className="build-doc-card" order={2}>
        <div className="stage-card__head">
          <span className="stage-card__title">Sprint 2 report · Draft</span>
        </div>
        <div className="build-doc__line">
          Stories completed <span>from the board</span>
        </div>
        <div className="build-doc__line">
          Sprint burnup <span>from the board</span>
        </div>
        <span className="build-doc__action">Finalize</span>
      </StageCard>
    </>
  );
}
