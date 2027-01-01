export interface TeamMember {
  id: string;
  name: string;
  /** What the questions about this person call them; missing when their profile has none. */
  firstName?: string;
  role: string;
  isCurrentUser: boolean;
  /** When they joined the team; missing when not known. */
  joinedAt?: string;
}

export interface TsrsAssignment {
  id: string;
  name: string;
  dueDate: string;
  projectName: string;
  projectId: string;
  /** The deadline instant from the backend; null or missing when not known. */
  dueAt?: string | null;
  /** The open date (YYYY-MM-DD); null or missing when not known. */
  openDate?: string | null;
  /** The late window's end from the backend; null or missing when there is none or it is not known. */
  acceptUntil?: string | null;
  /** The TSR's scrum master, who answers its Scrum Master step; null or missing when it has none. */
  scrumMasterId?: string | null;
}

export type TsrsTab = 'contributions' | 'team_feedback' | 'scrum_master';

export interface ContributionMap {
  [memberId: string]: number;
}

export interface FeedbackEntry {
  contribution: string;
  improvement: string;
}

export interface ScrumMasterEntry {
  tickets: string;
  assessment: string;
  notes: string;
}
