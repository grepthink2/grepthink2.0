import {
  BrainCircuit,
  Brush,
  ChartColumn,
  Cloud,
  Cpu,
  Database,
  FlaskConical,
  Gamepad2,
  Layers,
  MonitorCog,
  MonitorSmartphone,
  PenLine,
  ShieldCheck,
  Smartphone,
  UserRound,
  type LucideIcon,
} from 'lucide-react';

/**
 * The roles a project can be looking for (`projects.looking_for_roles`): the one list that Create
 * Project, the edit dialog, the project page and the Help Center read. A project stores a listed
 * role's id, or the label somebody typed. Not the team roles of `project_members.role`: Product Owner
 * and Scrum Master are left out, since offering them here would read as assigning one.
 */
export interface LookingForRole {
  /** What is stored. Never change one: projects hold it. */
  id: string;
  label: string;
  Icon: LucideIcon;
}

export const ROLE_OPTIONS: LookingForRole[] = [
  { id: 'frontend', label: 'Frontend Engineer', Icon: MonitorSmartphone },
  { id: 'backend', label: 'Backend Engineer', Icon: MonitorCog },
  { id: 'fullstack', label: 'Full-stack Engineer', Icon: Layers },
  { id: 'mobile', label: 'Mobile Engineer', Icon: Smartphone },
  { id: 'designer', label: 'Designer (UI/UX)', Icon: Brush },
  { id: 'database', label: 'Database', Icon: Database },
  { id: 'devops', label: 'DevOps / Cloud', Icon: Cloud },
  { id: 'qa', label: 'QA / Testing', Icon: FlaskConical },
  { id: 'ml-engineer', label: 'ML / AI Engineer', Icon: BrainCircuit },
  { id: 'data-engineer', label: 'Data Engineer', Icon: ChartColumn },
  { id: 'game-developer', label: 'Game Developer', Icon: Gamepad2 },
  { id: 'embedded', label: 'Embedded / Hardware', Icon: Cpu },
  { id: 'security', label: 'Security', Icon: ShieldCheck },
  { id: 'technical-writer', label: 'Technical Writer', Icon: PenLine },
];

/** The API's limits (`backend/app/projects/controller.py`). */
export const MAX_ROLES = 10;
export const ROLE_LABEL_MIN = 2;
export const ROLE_LABEL_MAX = 40;

/** Control characters, the Unicode line breaks and lone surrogates. */
const REFUSED = /[\p{Cc}\p{Zl}\p{Zp}\p{Cs}]/u;

export const isListedRole = (stored: string) => ROLE_OPTIONS.some(({ id }) => id === stored);

/** How to show a stored role: a listed one, or somebody's own label with a neutral icon. */
export const roleOf = (stored: string): LookingForRole =>
  ROLE_OPTIONS.find(({ id }) => id === stored) ?? { id: stored, label: stored, Icon: UserRound };

/**
 * The chosen roles with a typed one added, or why it can't be. The name of a listed role chooses that
 * role, and a role already chosen, whatever its case, changes nothing.
 */
export function addTypedRole(chosen: string[], typed: string): { roles: string[] } | { error: string } {
  const label = typed.trim();
  const same = (other: string) => other.toLowerCase() === label.toLowerCase();
  const role = ROLE_OPTIONS.find((option) => same(option.label) || same(option.id))?.id ?? label;

  const length = [...role].length; // characters, as the API counts them
  if (length < ROLE_LABEL_MIN || length > ROLE_LABEL_MAX) {
    return { error: `Use ${ROLE_LABEL_MIN} to ${ROLE_LABEL_MAX} characters` };
  }
  if (REFUSED.test(role)) return { error: 'Use plain text, without tabs or line breaks' };
  if (chosen.includes(role) || chosen.some(same)) return { roles: chosen };
  if (chosen.length >= MAX_ROLES) return { error: `Remove a role first: a project can have ${MAX_ROLES}` };
  return { roles: [...chosen, role] };
}
