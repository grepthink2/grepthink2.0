import React, { useRef } from 'react';
import { Layers, ListFilter, Mail, Upload, Loader2, Clock } from 'lucide-react';
import { Dropdown } from '@/components/Dropdown/Dropdown';
import { SearchField } from '@/components/SearchField/SearchField';
import type { FilterOption, RosterTab } from './rosterTypes';
import { FILTER_LABELS } from './rosterTypes';
import './ControlBar.scss';

const FILTER_OPTIONS = (Object.keys(FILTER_LABELS) as FilterOption[]).map((value) => ({ value, label: FILTER_LABELS[value] }));

const SEARCH_WORDS: Record<RosterTab, { label: string; placeholder: string }> = {
  students: { label: 'Search students by name or email', placeholder: 'Search students…' },
  tas: { label: 'Search TAs by name or email', placeholder: 'Search TAs…' },
};

interface ControlBarProps {
  /** The open tab: the search names it, and the filters and Invite All show for the students only. */
  tab: RosterTab;
  search: string;
  onSearchChange: (v: string) => void;
  filter: FilterOption;
  onFilterChange: (v: FilterOption) => void;
  /** The section filter's choices. It shows once there are any. */
  sections: { value: string; label: string }[];
  section: string;
  onSectionChange: (v: string) => void;
  /** Instructor-only — omit for student view */
  notRegisteredCount?: number;
  onInviteAll?: () => void;
  inviteAllLoading?: boolean;
  onRosterFileSelected?: (file: File) => void;
  onShowTimeline?: () => void;
}

const ControlBar: React.FC<ControlBarProps> = ({
  tab,
  search,
  onSearchChange,
  filter,
  onFilterChange,
  sections,
  section,
  onSectionChange,
  notRegisteredCount,
  onInviteAll,
  inviteAllLoading = false,
  onRosterFileSelected,
  onShowTimeline,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleUploadClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && onRosterFileSelected) {
      onRosterFileSelected(file);
    }
    e.target.value = '';
  };

  return (
    <div className="roster-control-bar">
      <SearchField
        className="roster-control-bar__search"
        label={SEARCH_WORDS[tab].label}
        placeholder={SEARCH_WORDS[tab].placeholder}
        value={search}
        onChange={onSearchChange}
      />

      {tab === 'students' && (
        <Dropdown
          label="Status filter"
          icon={<ListFilter size={15} />}
          value={filter}
          onChange={onFilterChange}
          options={FILTER_OPTIONS}
        />
      )}

      {tab === 'students' && sections.length > 0 && (
        <Dropdown
          label="Section filter"
          icon={<Layers size={15} />}
          value={section}
          onChange={onSectionChange}
          options={sections}
        />
      )}

      {tab === 'students' && onInviteAll && (
        <button
          className="roster-control-bar__btn roster-control-bar__btn--invite"
          onClick={onInviteAll}
          disabled={inviteAllLoading || notRegisteredCount === 0}
        >
          {inviteAllLoading ? (
            <Loader2 size={14} className="roster-control-bar__spinner" />
          ) : (
            <Mail size={14} />
          )}
          {inviteAllLoading ? 'Sending…' : 'Invite All Not Registered'}
          {!inviteAllLoading && notRegisteredCount !== undefined && (
            <span className="roster-control-bar__badge">{notRegisteredCount}</span>
          )}
        </button>
      )}

      {onShowTimeline && (
        <button
          className="roster-control-bar__btn roster-control-bar__btn--timeline"
          onClick={onShowTimeline}
          type="button"
        >
          <Clock size={14} />
          Timeline
        </button>
      )}

      {onRosterFileSelected && (
        <>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            className="roster-control-bar__file-input"
            onChange={handleFileChange}
          />
          <button
            className="roster-control-bar__btn roster-control-bar__btn--upload"
            onClick={handleUploadClick}
            type="button"
          >
            <Upload size={14} />
            Upload Roster
          </button>
        </>
      )}
    </div>
  );
};

export default ControlBar;
