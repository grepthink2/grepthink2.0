import React, { type ReactNode, type RefObject } from 'react';
import { FieldShell } from '@/components/FieldShell/FieldShell';
import SkillsSection from './SkillsSection';
import { ROLE_OPTIONS } from './constants';

interface TeamSidePanelProps {
  /** The column's first section, above the team's. */
  children?: ReactNode;
  teamSize: string;
  onTeamSizeChange: (value: string) => void;
  teamSizeError: string | null;
  teamSizeRef: RefObject<HTMLInputElement | null>;
  skills: string[];
  skillInput: string;
  onSkillInputChange: (value: string) => void;
  onAddSkill: (skill: string) => void;
  onRemoveSkill: (skill: string) => void;
  showSkillSuggestions: boolean;
  onShowSuggestionsChange: (show: boolean) => void;
  filteredSkills: string[];
  selectedRoles: string[];
  onToggleRole: (roleId: string) => void;
}

const TeamSidePanel: React.FC<TeamSidePanelProps> = ({
  children,
  teamSize,
  onTeamSizeChange,
  teamSizeError,
  teamSizeRef,
  skills,
  skillInput,
  onSkillInputChange,
  onAddSkill,
  onRemoveSkill,
  showSkillSuggestions,
  onShowSuggestionsChange,
  filteredSkills,
  selectedRoles,
  onToggleRole,
}) => {
  return (
    <div className="create-project__right-column">
      {children}

      <div className="create-project__section">
        <h3 className="create-project__section-title">Team Size</h3>
        <FieldShell label="Team size" hideLabel error={teamSizeError}>
          {({ id, describedBy, invalid }) => (
            <input
              ref={teamSizeRef}
              id={id}
              type="text"
              className="create-project__input"
              placeholder="How Many People?"
              value={teamSize}
              onChange={(e) => onTeamSizeChange(e.target.value)}
              aria-describedby={describedBy}
              aria-invalid={invalid || undefined}
            />
          )}
        </FieldShell>
      </div>

      <SkillsSection
        skills={skills}
        skillInput={skillInput}
        onSkillInputChange={onSkillInputChange}
        onAddSkill={onAddSkill}
        onRemoveSkill={onRemoveSkill}
        showSkillSuggestions={showSkillSuggestions}
        onShowSuggestionsChange={onShowSuggestionsChange}
        filteredSkills={filteredSkills}
      />

      <div className="create-project__section">
        <h3 className="create-project__section-title">Looking for</h3>
        <div className="create-project__roles">
          {ROLE_OPTIONS.map((role) => (
            <button
              key={role.id}
              className={`create-project__role-tag ${
                selectedRoles.includes(role.id) ? 'active' : ''
              }`}
              onClick={() => onToggleRole(role.id)}
            >
              {role.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export default TeamSidePanel;
