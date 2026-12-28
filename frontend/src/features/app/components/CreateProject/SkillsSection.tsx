import React from 'react';
import { Popover } from '@/components/Popover/Popover';
import { useHeld } from '@/components/hooks/usePresence';
import SkillTags from './SkillTags';

interface SkillsSectionProps {
  skills: string[];
  skillInput: string;
  onSkillInputChange: (value: string) => void;
  onAddSkill: (skill: string) => void;
  onRemoveSkill: (skill: string) => void;
  showSkillSuggestions: boolean;
  onShowSuggestionsChange: (show: boolean) => void;
  filteredSkills: string[];
}

const SkillsSection: React.FC<SkillsSectionProps> = ({
  skills,
  skillInput,
  onSkillInputChange,
  onAddSkill,
  onRemoveSkill,
  showSkillSuggestions,
  onShowSuggestionsChange,
  filteredSkills,
}) => {
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && skillInput.trim()) {
      e.preventDefault();
      onAddSkill(skillInput.trim());
    }
  };

  const field = (
    <div className="create-project__skills-input-wrapper">
      <input
        type="text"
        className="create-project__input"
        placeholder="Add Skill"
        value={skillInput}
        onChange={(e) => {
          onSkillInputChange(e.target.value);
          onShowSuggestionsChange(true);
        }}
        onKeyDown={handleKeyDown}
        onFocus={() => onShowSuggestionsChange(true)}
        // The field keeps its focus after a choice or Esc, so a press on it has to open the list again.
        onClick={() => onShowSuggestionsChange(true)}
        onBlur={() => onShowSuggestionsChange(false)}
      />
      <button
        className="create-project__add-skill-button"
        onClick={() => skillInput.trim() && onAddSkill(skillInput.trim())}
      >
        +
      </button>
    </div>
  );

  // Choosing a skill clears the field as the list leaves, and it goes on showing what was found.
  const open = showSkillSuggestions && filteredSkills.length > 0;
  const suggestions = useHeld(open ? filteredSkills.slice(0, 8).map((skill) => (
    <div
      key={skill}
      className="create-project__skill-suggestion"
      onClick={() => onAddSkill(skill)}
    >
      {skill}
    </div>
  )) : null);

  return (
    <div className="create-project__section">
      <h3 className="create-project__section-title">Skills</h3>
      <div className="create-project__skills-container">
        <Popover
          open={open}
          onClose={() => onShowSuggestionsChange(false)}
          anchor={field}
          padded={false}
          className="create-project__skill-suggestions"
          // The field keeps its focus, so a press here is not the blur that closes the list.
          onMouseDown={(e) => e.preventDefault()}
        >
          {suggestions}
        </Popover>

        <SkillTags skills={skills} onRemove={onRemoveSkill} />
      </div>
    </div>
  );
};

export default SkillsSection;
