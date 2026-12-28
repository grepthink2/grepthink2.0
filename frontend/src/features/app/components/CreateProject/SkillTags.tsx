import { useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { usePresence } from '@/components/hooks/usePresence';

interface SkillTagProps {
  skill: string;
  on: boolean;
  /** It joined tags that were already there: it fades in. */
  added: boolean;
  onRemove: () => void;
  onGone: () => void;
}

function SkillTag({ skill, on, added, onRemove, onGone }: SkillTagProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const { mounted, leaving, opened } = usePresence(on, ref);
  const gone = useEffectEvent(onGone);
  useLayoutEffect(() => {
    if (!mounted) gone();
  }, [mounted]);

  if (!mounted) return null;
  const motion = leaving ? ' create-project__skill-tag--leaving' : added || opened ? ' create-project__skill-tag--arriving' : '';
  return (
    <span
      ref={ref}
      className={`create-project__skill-tag${motion}`}
      onClick={onRemove}
      title={`Click to remove ${skill}`}
    >
      {skill}
      <span className="create-project__skill-remove">×</span>
    </span>
  );
}

interface SkillTagsProps {
  skills: string[];
  onRemove: (skill: string) => void;
}

/** The chosen skills. One that joins or leaves fades, in its own place, and the others move at once. */
export default function SkillTags({ skills, onRemove }: SkillTagsProps) {
  const [shown, setShown] = useState(() => ({ skills, tags: skills.map((skill) => ({ skill, added: false })) }));
  if (skills !== shown.skills) {
    const known = new Set(shown.tags.map((tag) => tag.skill));
    setShown({
      skills,
      tags: [...shown.tags, ...skills.filter((skill) => !known.has(skill)).map((skill) => ({ skill, added: true }))],
    });
  }

  return (
    <div className="create-project__skills-tags">
      {shown.tags.map(({ skill, added }) => (
        <SkillTag
          key={skill}
          skill={skill}
          on={skills.includes(skill)}
          added={added}
          onRemove={() => onRemove(skill)}
          onGone={() => setShown((now) => ({ ...now, tags: now.tags.filter((tag) => tag.skill !== skill) }))}
        />
      ))}
    </div>
  );
}
