import { useEffect, useState } from 'react';
import { api, type ApiProject, type ApiStudent } from '@/lib/api';
import type { Team } from '../model/types';

export interface ClassTeams {
  /** The teams with someone on them, by name. */
  teams: Team[];
  loading: boolean;
  failed: boolean;
}

const NO_TEAMS: Team[] = [];

function teamsOf(projects: ApiProject[], students: ApiStudent[]): Team[] {
  return projects
    .map((p) => ({
      id: p.id,
      name: p.name,
      members: students
        .filter((s) => s.project_id === p.id && s.enrollment_role !== 'ta' && s.user_id)
        .map((s) => ({ user_id: s.user_id as string, name: [s.first_name, s.last_name].filter(Boolean).join(' ') || 'A student' })),
    }))
    .filter((t) => t.members.length > 0)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** A class's teams and their members, for the names a form is shown with. */
export function useClassTeams(classId: string | null): ClassTeams {
  const [found, setFound] = useState<{ classId: string; teams: Team[] | null } | null>(null);
  useEffect(() => {
    if (!classId) return undefined;
    let current = true;
    api.getClassProjectsOverview(classId).then(
      ({ projects, students }) => current && setFound({ classId, teams: teamsOf(projects, students) }),
      () => current && setFound({ classId, teams: null }),
    );
    return () => {
      current = false;
    };
  }, [classId]);
  const mine = found?.classId === classId ? found : null;
  return { teams: mine?.teams ?? NO_TEAMS, loading: Boolean(classId) && !mine, failed: mine?.teams === null };
}
