import React, { useCallback, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { Popover } from '@components/Popover/Popover';
import { useHeld } from '@components/hooks/usePresence';
import type { MockProject, ProjectChoice } from './interestTypes';

interface RankedProjectSlotProps {
  rank: number;
  choice: ProjectChoice | null;
  /** Project ids already used by sibling slots (to prevent duplicates). */
  takenIds: Set<string>;
  /** Available projects to pick from (the class roster of projects). */
  projects: MockProject[];
  onSelect: (choice: ProjectChoice) => void;
  onClear: () => void;
  onReasoningChange: (reasoning: string) => void;
}

const RankedProjectSlot: React.FC<RankedProjectSlotProps> = ({
  rank,
  choice,
  takenIds,
  projects,
  onSelect,
  onClear,
  onReasoningChange,
}) => {
  const [query, setQuery] = useState('');
  const [open, setOpen]   = useState(false);

  const close = useCallback(() => {
    setOpen(false);
    setQuery('');
  }, []);

  const available = projects.filter(
    (p) => !takenIds.has(p.id) && p.name.toLowerCase().includes(query.toLowerCase()),
  );

  const isFilled = choice !== null;
  const isListed = open && !isFilled;

  const list = available.length === 0 ? (
    <div className="if-dropdown-list__empty">
      {query ? 'No projects match your search' : 'No projects available'}
    </div>
  ) : (
    available.map((p) => (
      <button
        key={p.id}
        type="button"
        className="if-dropdown-list__item"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          onSelect({ projectId: p.id, projectName: p.name, reasoning: '' });
          close();
        }}
      >
        <span className="if-dropdown-list__name">{p.name}</span>
        {p.description && (
          <span className="if-dropdown-list__sub">{p.description}</span>
        )}
      </button>
    ))
  );
  // The list leaves with what it showed: a pick empties the search, and takes its project off the list.
  const listed = useHeld(isListed ? list : null);

  return (
    <div className={`if-slot${isFilled ? ' if-slot--filled' : ''}`}>
      <div className="if-slot__rank">#{rank}</div>

      <div className="if-slot__card">
        <div className="if-slot__picker">
          <Popover
            open={isListed}
            onClose={close}
            padded={false}
            className="if-dropdown-list"
            anchor={isFilled ? (
              <div className="if-slot__selected">
                <span className="if-slot__selected-name">{choice!.projectName}</span>
                <button
                  type="button"
                  className="if-slot__clear"
                  onClick={() => { onClear(); close(); }}
                  aria-label={`Clear project for rank ${rank}`}
                >
                  <X size={14} />
                </button>
              </div>
            ) : (
              <div
                className="if-slot__trigger"
                onClick={() => setOpen(true)}
              >
                <input
                  type="text"
                  className="if-slot__search"
                  placeholder="Select a project…"
                  value={query}
                  onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
                  onFocus={() => setOpen(true)}
                />
                <ChevronDown size={15} className={`if-chevron${open ? ' if-chevron--open' : ''}`} />
              </div>
            )}
          >
            {listed}
          </Popover>
        </div>

        <div className="if-slot__body">
          <textarea
            className="if-textarea if-slot__reasoning"
            rows={2}
            placeholder="Why are you interested in this project? What skills or ideas would you bring?"
            value={choice?.reasoning ?? ''}
            disabled={!isFilled}
            onChange={(e) => onReasoningChange(e.target.value)}
          />
        </div>
      </div>
    </div>
  );
};

export default RankedProjectSlot;
