/** A team the reader may see in the TSR viewer. */
export interface ViewerTeam {
  id: string;
  name: string;
  /** How many members it has, when that is known. */
  members?: number;
}

export const byTeamName = (a: ViewerTeam, b: ViewerTeam): number => a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
