import { Users } from 'lucide-react';
import { Dropdown } from '@components/Dropdown/Dropdown';
import type { Team } from '../../model/types';

const NONE = [{ value: '', label: 'No team yet' }];

/** The team the form borrows its names from. */
export function TeamPicker({ label, team, teams, onTeam }: { label: string; team: Team | null; teams: Team[]; onTeam: (id: string) => void }) {
  return (
    <Dropdown
      compact
      label={label}
      icon={<Users size={14} aria-hidden="true" />}
      value={team?.id ?? ''}
      disabled={!teams.length}
      options={teams.length ? teams.map((t) => ({ value: t.id, label: t.name })) : NONE}
      onChange={onTeam}
    />
  );
}
