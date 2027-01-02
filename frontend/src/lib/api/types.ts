/** Request and response types for the backend API, re-exported by lib/api.ts. */

/** The signed-in user's role in one class: its creator, a TA, or an enrolled student. */
export type ClassRole = 'instructor' | 'ta' | 'student';

/** A school, as a class row embeds it. */
export interface ApiInstitutionSummary {
  id: string;
  name: string;
  slug: string;
}

/** A school with the email domains that count as its school email (GET /api/institutions). */
export interface ApiInstitution extends ApiInstitutionSummary {
  email_domains: string[];
  /** The school's IANA time zone, e.g. "Europe/Istanbul". */
  timezone: string;
}

/** How often a class's sprints start: every week, every two weeks, or on the same day each month. */
export type ApiSprintFrequency = 'weekly' | 'biweekly' | 'monthly';

export interface ApiClass {
  id: string;
  name: string;
  description?: string;
  course_code?: string;
  created_by: string;
  created_at: string;
  teacher_email?: string;
  term?: string;
  start_date?: string;
  /** The last day of classes, before finals (YYYY-MM-DD); null until the class has one. */
  end_date?: string | null;
  year?: number;
  /** The class card's banner; null once its instructor has removed the image. */
  image_url?: string | null;
  status?: 'active' | 'complete';
  /** My Classes: live enrollment count from class_enrollments. */
  enrolled_count?: number;
  /** The school the class belongs to; null when unassigned. */
  institution?: ApiInstitutionSummary | null;
  institution_id?: string | null;
  /** The class's task board elsewhere, its sidebar's "Tasks - External" item; null hides it. */
  external_tasks_url?: string | null;
  /**
   * The class's sprint schedule, which gives every team its "Sprint 1" … "Sprint N": how many
   * sprints (1–20). This and the next two are null until the instructor sets a schedule, and are
   * missing from a class the caller is enrolled in: only its instructor's rows carry them.
   */
  sprint_count?: number | null;
  /** How often the sprints start; null or missing as `sprint_count`. */
  sprint_frequency?: ApiSprintFrequency | null;
  /** The first sprint's first day (YYYY-MM-DD); null or missing as `sprint_count`. */
  sprints_start_on?: string | null;
}

/** A class of the caller's, as GET /api/classes lists it. */
export interface ApiMyClass extends ApiClass {
  /** The caller's role in the class. Only the list says it: the answer to a create, an edit or a join does not. */
  my_role: ClassRole;
  /** The school the class belongs to; null when it has none. */
  institution: ApiInstitutionSummary | null;
}

/** A class's sprint schedule as PATCH /api/classes/{class_id}/sprints takes it: all three are needed. */
export interface ApiClassSprintSchedule {
  /** How many sprints, 1–20. */
  sprint_count: number;
  sprint_frequency: ApiSprintFrequency;
  /** The first sprint's first day (YYYY-MM-DD). */
  sprints_start_on: string;
}

/**
 * Class-level role on a class_enrollments row. A TA is an enrollment with 'ta', whatever the
 * account role (profiles.role) is.
 */
export type EnrollmentRole = 'student' | 'ta';

export interface ApiStudent {
  id: string;
  email: string;
  user_id?: string;
  role: string;
  /** Class-scoped role: 'student' or 'ta'. */
  enrollment_role: EnrollmentRole;
  first_name?: string;
  last_name?: string;
  project_id?: string | null;
  project_name?: string | null;
}

/** A TA in a class, with the projects they oversee. */
export interface ApiClassTA {
  id: string;
  name: string;
  email: string | null;
  projects: { id: string; name: string | null }[];
  /** The instructor lets this TA set, move or remove the late window of the class's TSR assignments. */
  can_extend_deadlines: boolean;
  /** How many late windows this TA has opened or moved in this class (the instructor's are not counted). */
  late_windows_opened: number;
}

// ----- TA meeting schedule + attendance (app/attendance backend) ------------

export type AttendanceStatus = 'present' | 'late' | 'absent' | 'unmarked';

export interface ApiAssignedTa {
  id: string;
  name: string | null;
  email?: string | null;
  image_url?: string | null;
}

export interface ApiTeamMeeting {
  project_id: string;
  project_name: string;
  /** The weekly meeting slot row this entry reflects; null until one exists. */
  meeting_id?: string | null;
  meeting_day?: string | null;
  meeting_time?: string | null;
  zoom_url?: string | null;
  assigned_ta?: ApiAssignedTa | null;
  attendance_present: number;
  attendance_total: number;
  /** The viewer's own status for the selected meeting; null when they are not on this team. */
  viewer_status?: AttendanceStatus | null;
}

/** A team's weekly TA meeting slot, as PATCH /api/projects/{project_id}/meeting answers it. */
export interface ApiProjectMeetingSlot {
  project_id: string;
  meeting_id: string;
  meeting_in_week: number;
  meeting_day: string | null;
  meeting_time: string | null;
  zoom_url: string | null;
}

export interface ApiTAMeetingSchedule {
  class_id: string;
  week_number: number;
  total_weeks: number;
  week_of?: string | null;
  /** Which meeting within the week this schedule's attendance reflects (1..meetings_per_week). */
  meeting_in_week: number;
  /** TA meetings per week for this class (1 = once weekly). */
  meetings_per_week: number;
  meeting_duration_minutes?: number | null;
  /** total_weeks * meetings_per_week. */
  total_meetings: number;
  teams: ApiTeamMeeting[];
}

/** A TA on the final-review schedule (Home TA, or the claimed Review TA). */
export interface ApiFinalReviewTa {
  user_id: string;
  name: string | null;
  email?: string | null;
  claimed_at?: string | null;
}

/** One team's row on the final-review schedule. */
export interface ApiFinalReviewTeam {
  project_id: string;
  name: string | null;
  /** ISO timestamptz of the team's review slot; null = unscheduled. */
  final_review_at: string | null;
  home_ta: ApiFinalReviewTa | null;
  /** The additional reviewer; null = open seat. */
  review_ta: ApiFinalReviewTa | null;
}

export interface ApiFinalReviewSchedule {
  class_id: string;
  /** The ONE shared Zoom room every final review happens in. */
  review_zoom_url: string | null;
  review_period_open: boolean;
  /** Teams where the current viewer is the Review TA. */
  my_review_count: number;
  teams: ApiFinalReviewTeam[];
}

/** One instructor-posted final-review slot (60 minutes) and the team that booked it. */
export interface ApiReviewSlot {
  id: string;
  /** ISO timestamptz, e.g. "2026-12-07T17:00:00+00:00". */
  starts_at: string;
  duration_minutes: number;
  /** The team holding the slot; null = free. */
  team: { project_id: string; name: string } | null;
}

/** A class's final-review slots, as GET /api/tas/classes/{class_id}/review-slots answers them. */
export interface ApiReviewSlots {
  class_id: string;
  /** The class's review sign-up window (classes.review_period_open). */
  signups_open: boolean;
  /** Every slot in the class, in starts_at order. */
  slots: ApiReviewSlot[];
  /** The caller's own team; null when the caller is on no team (staff). */
  my_team: {
    project_id: string;
    name: string;
    is_product_owner: boolean;
    slot_id: string | null;
    starts_at: string | null;
    /** The shared review room; it and both reviewers are filled in only once the team holds a slot. */
    zoom_url: string | null;
    home_ta: { user_id: string; name: string } | null;
    review_ta: { user_id: string; name: string } | null;
  } | null;
  /** Teams without a slot, by name: for the instructor and class TAs only, empty for anyone else. */
  unbooked_teams: {
    project_id: string;
    name: string;
    product_owner: { user_id: string; name: string } | null;
  }[];
  /** The shared review room: for the instructor and class TAs only, null for anyone else. */
  review_zoom_url: string | null;
}

/** A booked slot: a team's first booking, or a move from the slot it held. */
export interface ApiReviewSlotBooking {
  status: 'booked' | 'moved';
  slot_id: string;
  starts_at: string;
}

/** Who entered a final-review score row: the team's Home TA (3 category
 * scores), its Review TA (one overall), or the instructor (one overall). */
export type FinalReviewScoreRole = 'home' | 'review' | 'instructor';

/** One student's saved scores for one scorer role (1.0–5.0, 0.1 steps). */
export interface ApiFinalReviewScoreRow {
  student_id: string;
  role: FinalReviewScoreRole;
  product: number | null;
  team: number | null;
  scrum: number | null;
  overall: number | null;
  notes: string | null;
  scored_by?: string | null;
  updated_at?: string | null;
}

/** The Review TA's structured notes worksheet for a team. */
export interface ApiFinalReviewNotes {
  content: Record<string, unknown>;
  template_version: number;
  updated_by?: string | null;
  updated_at?: string | null;
}

export interface ApiFinalReviewMember {
  user_id: string;
  name: string | null;
  email?: string | null;
}

export interface ApiFinalReviewDetail {
  project: { project_id: string; name: string | null; final_review_at: string | null };
  review_zoom_url: string | null;
  review_period_open: boolean;
  home_ta: ApiFinalReviewTa | null;
  review_ta: ApiFinalReviewTa | null;
  members: ApiFinalReviewMember[];
  scores: ApiFinalReviewScoreRow[];
  notes: ApiFinalReviewNotes | null;
  /** The viewer's relationship to THIS team (drives which columns are editable). */
  viewer_role: 'instructor' | 'home' | 'review' | 'ta';
}

/** Editable score fields for one student (role decides which apply). */
export interface FinalReviewScoreEntry {
  student_id: string;
  product?: number | null;
  team?: number | null;
  scrum?: number | null;
  overall?: number | null;
  notes?: string | null;
}

export interface ApiAttendanceEntry {
  person_id: string;
  name: string | null;
  email?: string | null;
  image_url?: string | null;
  status: AttendanceStatus;
}

export interface ApiTeamAttendance {
  project_id: string;
  week_number: number;
  meeting_in_week: number;
  entries: ApiAttendanceEntry[];
}

/** A class member with their class-TA designation flag (attendance feature). */
export interface ApiClassTa {
  user_id: string;
  name: string | null;
  email?: string | null;
  image_url?: string | null;
  is_ta: boolean;
}

/** A TA assigned to a specific project. */
export interface ApiProjectTA {
  user_id: string;
  name: string;
  email: string | null;
  assigned_at?: string;
  /** As on `ApiProjectMember`. */
  can_message?: boolean;
}

export interface ApiRosterStudent {
  id: string;
  name: string;
  email: string;
  first_name?: string;
  last_name?: string;
  roster_email?: string;
  grepthink_email?: string;
  project?: string;
  class_status: 'enrolled' | 'waitlisted' | 'dropped' | 'not_on_roster' | 'manual';
  grepthink_status: 'registered' | 'not_registered';
  /** Class-scoped role: 'student' or 'ta' (only meaningful when registered). */
  enrollment_role?: EnrollmentRole;
  projects: string[];
  /** The teams a TA is the meeting TA of, by name; empty for everyone else. A Review TA's teams are not here. */
  ta_projects?: string[];
  /** roster_entries.id — present only for manually added rows; used to delete them. */
  roster_entry_id?: string | null;
  /** The sections they are in, with their status in each; for the class's instructor and TAs only. */
  sections?: { name: string; status: ApiRosterStudent['class_status'] }[];
}

export interface ApiRosterTimelineStudent {
  id: string;
  name: string;
  email: string;
  class_status: ApiRosterStudent['class_status'];
  enrolled_at: string | null;
  team_joined_at: string | null;
  project_name: string | null;
  dropped_at: string | null;
}

/** A roster row left out for having no email: its line in the CSV, and the student's name if it has one. */
export interface ApiSkippedRosterRow {
  row: number;
  name: string | null;
}

/** A section and its students, without the Dropped ones. `name` is null for a file, or a roster, that names no sections. */
export interface ApiRosterSection {
  name: string | null;
  students: number;
}

/** What a roster upload did, or would do for a dry run. */
export interface ApiRosterUploadResult {
  inserted_count: number;
  matched_count: number;
  removed_from_teams: number;
  skipped_rows: ApiSkippedRosterRow[];
  /** What the file lists. */
  sections: ApiRosterSection[];
  /** What goes from the roster. */
  replaced: ApiRosterSection[];
  /** What stays on it. */
  kept: ApiRosterSection[];
  /** How many students the file has, and how many the rows that go have: each once, without the Dropped ones. */
  student_count: number;
  replaced_count: number;
  /** How many students the roster loses. */
  left_out: number;
  /** The file's Dropped students who are on a team, once for each team. */
  leaving_teams: { name: string; project_name: string }[];
}

export interface ApiBulkInviteResult {
  /** `status` is "queued" for an email the outbox is still trying to send. */
  results: { email: string; status: string }[];
  enrolled_count: number;
  invited_count: number;
  /** Invite emails waiting in the outbox. */
  queued_count: number;
}

export interface ApiProfile {
  id: string;
  email: string;
  role: string;
  first_name?: string;
  last_name?: string;
  linkedin?: string;
  github?: string;
  image_url?: string;
  edu_email?: string;
  /** Plain text, 500 characters at most; null when not filled in. */
  bio?: string | null;
  /** Plain text, 100 characters at most; null when not filled in. */
  location?: string | null;
}

/** Someone as a profile page or a list names them: `name` is '' for a person who has entered none. */
export interface ApiPersonRef {
  id: string;
  name: string;
  image_url: string | null;
}

/** A person's team in one class, with their teammates (not the person). */
export interface ApiPersonTeam {
  project_id: string;
  name: string;
  /** The stored `project_members.role` ('product owner'), or null. */
  project_role: string | null;
  members: ApiPersonRef[];
}

/** A class the viewer and the person are both in, with each one's role there. */
export interface ApiPersonSharedClass {
  class_id: string;
  /** The class's name ("CSE 115A"). Its `course_code` is the code that joins it, and is never sent. */
  class_name: string;
  term: string | null;
  year: number | null;
  status: 'active' | 'complete';
  /** The class's school; null when it has none. */
  institution: { id: string; name: string } | null;
  /** The person's role in the class. */
  role: ClassRole;
  /** The viewer's own role in the class. */
  viewer_role: ClassRole;
  team: ApiPersonTeam | null;
}

/**
 * GET /api/profiles/{user_id}: one person as the viewer may see them. The server decides every
 * field: `school_email` is absent unless the viewer is the person, or staff of a shared class in
 * which the person is a student. `shared` is every class of the person's on their own page.
 */
export interface ApiPersonProfile {
  person: ApiPersonRef & {
    github: string | null;
    linkedin: string | null;
    /** What the person wrote about themself: plain text, with its line breaks. */
    bio?: string | null;
    location?: string | null;
    /** False on your own page, and for someone who has no account here. Missing: true. */
    can_message?: boolean;
    school_email?: string | null;
  };
  shared: ApiPersonSharedClass[];
  is_self: boolean;
}

export interface ApiProject {
  id: string;
  class_id: string;
  name: string;
  description?: string;
  created_by: string;
  created_at: string;
  creator_email?: string;
  team_size?: number;
  looking_for_roles?: string[];
  skills?: string[];
  /** Current user's role on this project (from API). */
  user_role?: string | null;
  member_count?: number;
  image_url?: string;
  /** Assigned product owner / scrum master (from API). */
  product_owner_name?: string | null;
  product_owner_email?: string | null;
  scrum_master_name?: string | null;
  scrum_master_email?: string | null;
  /** Aggregated team sentiment from TSRs: 'positive' | 'neutral' | 'negative'. */
  sentiment?: 'positive' | 'neutral' | 'negative' | null;
  // Sponsor information
  sponsor_name?: string;
  sponsor_company?: string;
  sponsor_email?: string;
  sponsor_website?: string;
  sponsor_description?: string;
}

export interface ApiProjectJoinRequest {
  request_id: string;
  user_id: string;
  email?: string;
  user_role?: string;
  requested_at?: string;
  status: string;
  message?: string | null;
  project_id?: string;
  project_name?: string;
  member_count?: number;
  sponsor_company?: string;
  course_label?: string;
  image_url?: string | null;
}

/** A pending student join request on a team the caller reviews (GET /api/projects/incoming-join-requests). */
export interface ApiIncomingJoinRequest extends ApiProjectJoinRequest {
  project_id: string;
  project_name: string;
  member_count: number;
}

export interface ApiProjectPendingInvite {
  request_id: string;
  user_id: string;
  email?: string;
  invited_at?: string;
}

/** A team membership as saved (`project_members`): what adding, accepting and placing someone answer. */
export interface ApiProjectMembership {
  project_id: string;
  user_id: string;
  /** `owner`, `product owner`, `scrum master`, `admin` or `member`. */
  role: string;
}

/**
 * A join request or a team invitation as saved (a `project_join_requests` row): what asking to join
 * and inviting someone answer. `invited_by` is set on an invitation; `message` is the requester's note.
 */
export interface ApiJoinRequestRow {
  id: string;
  project_id: string;
  user_id: string;
  request_status: string;
  invited_by: string | null;
  message?: string | null;
}

export interface ApiProjectMember {
  user_id: string;
  email?: string;
  project_role: string;
  joined_at: string;
  first_name?: string;
  last_name?: string;
  linkedin?: string;
  github?: string;
  image_url?: string;
  /** The school email: only for the class instructor, the class's TAs and the member's own row. */
  edu_email?: string | null;
  /** False for yourself, and for someone from the old GrepThink who has no account here. */
  can_message?: boolean;
}

/**
 * One of a team's own one-off meetings (/api/projects/{project_id}/meetings), which its Product
 * Owner keeps. Not the TA's weekly slot: that is ApiTeamMeeting.
 */
export interface ApiProjectMeeting {
  id: string;
  project_id: string;
  title: string;
  /** ISO 8601 instant with its offset, e.g. "2026-10-20T22:00:00+00:00". */
  starts_at: string;
  duration_minutes: number;
  location: string | null;
  zoom_url: string | null;
  note: string | null;
  /** Null once the creator's profile is deleted. */
  created_by: string | null;
  updated_at: string;
}

/** The body that adds a team meeting (POST); a PATCH sends any part of it. */
export interface ProjectMeetingPayload {
  title: string;
  /** ISO 8601 with an offset: the API refuses a time without one. */
  starts_at: string;
  duration_minutes: number;
  location: string | null;
  zoom_url: string | null;
  note: string | null;
}

export interface CreateProjectPayload {
  class_id: string;
  name: string;
  description?: string;
  team_size: number;
  looking_for_roles?: string[];
  skills?: string[];
  // Sponsor information
  sponsor_name?: string;
  sponsor_company?: string;
  sponsor_email?: string;
  sponsor_website?: string;
  sponsor_description?: string;
}

export interface CreateTsrPayload {
  evaluatee_id: string;
  percent_contribution: number;
  positive_feedback: string;
  constructive_feedback: string;
  scrum_master_tickets?: string;
  scrum_master_assessment?: string;
  scrum_master_notes?: string;
  week?: number;
  assignment_id: string;
}

export interface ApiTSR {
  id?: string;
  evaluator_id?: string;
  evaluatee_id?: string;
  percent_contribution: number;
  positive_feedback: string;
  constructive_feedback: string;
  scrum_master_tickets?: string;
  scrum_master_assessment?: string;
  scrum_master_notes?: string;
  email?: string;
  assignment_id?: string;
  created_at?: string;
}

/** A team in an assignment's TSR overview (GET /api/assignments/:id/tsr-overview). */
export interface ApiTsrOverviewProject {
  id: string;
  name: string;
  /** The team's scrum master when the TSR opened; null when it had none. */
  scrum_master_id: string | null;
}

/** TSR row returned by GET/PATCH /api/assignments/:id/tsrs */
export interface ApiAssignmentTsrEntry {
  tsr_id: string;
  evaluator_id: string;
  evaluatee_id: string;
  project_id?: string;
  evaluator_name?: string;
  evaluatee_name?: string;
  percent_contribution: number;
  positive_feedback: string;
  constructive_feedback?: string;
  scrum_master_tickets?: string;
  scrum_master_assessment?: string;
  scrum_master_notes?: string;
  submitted_at?: string | null;
  updated_at?: string | null;
}

/** Someone a TSR expected a submission from who sent none. `name` is empty without a profile. */
export interface ApiTsrNonSubmitter {
  id: string;
  name: string;
}

/** GET /api/assignments/:id/tsr-overview: one TSR, every team the caller may read. */
export interface ApiTsrOverview {
  assignment: ApiAssignment;
  projects: ApiTsrOverviewProject[];
  entries: ApiAssignmentTsrEntry[];
  /** By project id; a team the TSR expected nothing from has no key. */
  non_submitters_by_project: Record<string, ApiTsrNonSubmitter[]>;
  /** Whether `checkTsrTexts` is switched on. */
  text_checks: boolean;
}

/** One team's part of one TSR, as the overview of that TSR gives it. */
export interface ApiTeamTsr {
  assignment: ApiAssignment;
  /** The team's scrum master when the TSR opened; null when it had none. */
  scrum_master_id: string | null;
  entries: ApiAssignmentTsrEntry[];
  non_submitters: ApiTsrNonSubmitter[];
}

/** GET /api/projects/:id/tsrs: one team, every TSR, newest due date first. */
export interface ApiTeamTsrs {
  tsrs: ApiTeamTsr[];
  /** Whether `checkTsrTexts` is switched on. */
  text_checks: boolean;
}

/** A TSR's two written answers: `positive_feedback` and `constructive_feedback`. */
export type TsrQuestion = 'went_well' | 'to_improve';

/** Two answers to compare, by `tsr_id`: of one team, about one person. */
export interface TsrTextPair {
  a: string;
  b: string;
}

/** A pair with the model's probability, 0 to 1, that both texts come from one piece of writing. */
export interface ApiTsrTextCheck extends TsrTextPair {
  same_text: number;
}

export interface UpdateAssignmentTsrPayload {
  percent_contribution?: number;
  positive_feedback?: string;
  constructive_feedback?: string;
  scrum_master_tickets?: string;
  scrum_master_assessment?: string;
  scrum_master_notes?: string;
}

/** `custom` is an assignment whose questions are a form; it never becomes another type, nor another type it. */
export type ApiAssignmentType = 'tsr' | 'interest_form' | 'feedback' | 'custom';

export interface ApiAssignment {
  id: string;
  /** Backend uses capital T for this column */
  Title: string;
  open_date: string;
  close_date: string;
  status: 'draft' | 'publish';
  class_id: string;
  assignment_type?: ApiAssignmentType;
  created_at?: string;
  /** Instructor list: any TSR row exists for this assignment */
  has_tsr_responses?: boolean;
  /** Instructor list, TSRs only: the teams and students counted at the due date, and who submitted. */
  teams_total?: number;
  /** Teams where every counted member submitted. */
  teams_complete?: number;
  /** Teams where some, not all, counted members submitted. */
  teams_partial?: number;
  students_total?: number;
  students_submitted?: number;
  /** Of `feedback_total`: the class's students, without its TAs and those the roster marks dropped. */
  feedback_submitted?: number;
  feedback_total?: number;
  /** Instructor list: anyone answered this feedback form, a TA too, who is not counted. */
  has_feedback_responses?: boolean;
  /** Custom assignments only, for every reader; null while there is no form (the instructor's list). */
  form_filled_in_by?: 'each_student' | 'team' | null;
  /** Instructor list, custom assignments only: how its form stands. It can be published once the form is. */
  form_status?: 'none' | 'draft' | 'published';
  /** Published, and its draft differs from what is published. */
  form_has_changes?: boolean;
  /** Of `form_total`: students, or teams with a student on them when the form is filled in one per team. */
  form_submitted?: number;
  form_total?: number;
  /**
   * The deadline instant: the first moment after close_date in the school's time zone. Null for an
   * assignment stored without one, which the database allows, and missing from a feedback overview's
   * assignment; `assignmentDeadline` (lib/dateUtils.ts) then goes by close_date.
   */
  due_at?: string | null;
  /** Late-submission window; null or missing = the assignment closes at due_at. */
  accept_until?: string | null;
}

/** One of the caller's teams in an assignment's class, and whether they have submitted the TSR for it. */
export interface ApiAssignmentTeam {
  id: string;
  name: string;
  submitted: boolean;
  /** Who answers this TSR's Scrum Master step on this team: its scrum master when the TSR opened; null when it had none. */
  scrum_master_id: string | null;
}

/**
 * One assignment by its id (GET /api/assignments/:id), for the page a link opens: the row, and for a
 * TSR the caller's teams in its class (none for the instructor, and for any other type).
 */
export interface ApiAssignmentDetail {
  id: string;
  Title: string;
  assignment_type?: ApiAssignmentType | null;
  status: 'draft' | 'publish';
  class_id: string;
  open_date: string;
  close_date: string;
  due_at?: string | null;
  accept_until?: string | null;
  teams: ApiAssignmentTeam[];
  /** A custom assignment only; null while it has no form, which only the instructor sees. */
  form_filled_in_by?: 'each_student' | 'team' | null;
}

/** The caller's own submissions across a class's assignments (GET /api/assignments/my-submissions). */
export interface ApiMySubmissions {
  /** One entry per (TSR assignment, project) the caller evaluated for; project_id is null only on legacy rows. */
  tsrs: { assignment_id: string; project_id: string | null }[];
  /** Feedback assignments the caller has answered. */
  feedback_assignment_ids: string[];
  /** One entry per place of a custom assignment the caller, or their team, submitted; no team is null. */
  custom: { assignment_id: string; project_id: string | null }[];
}

/** Fallback when the submissions read fails: treat everything as not yet submitted. */
export const emptyMySubmissions = (): ApiMySubmissions => ({ tsrs: [], feedback_assignment_ids: [], custom: [] });

/** Roster alerts for one active class the caller created (GET /api/classes/attention-summary). */
export interface ApiClassAttention {
  class_id: string;
  /** When the official roster was uploaded; null if it never was. */
  roster_uploaded_at: string | null;
  /** Students registered on GrepThink who are not on the official roster (TAs excluded). */
  not_on_roster: number;
}

export interface ApiTurnInStats {
  rate: number;
  teamsSubmitted: { count: number; total: number };
  partialSubmissions: { count: number; total: number };
  currentAssignment?: string | null;
  closeDate?: string | null;
}

export interface CreateAssignmentPayload {
  class_id: string;
  title: string;
  open_date: string;
  close_date: string;
  /** A custom assignment is created as a draft. */
  status?: 'draft' | 'publish';
  assignment_type?: ApiAssignmentType;
}

export interface UpdateAssignmentPayload {
  title?: string;
  open_date?: string;
  close_date?: string;
  status?: 'draft' | 'publish';
  assignment_type?: ApiAssignmentType;
  /** An ISO instant with its offset (e.g. `date.toISOString()`): the backend reads a value without one as UTC. */
  accept_until?: string;
  clear_accept_until?: boolean;
}

export interface SubmitFeedbackPayload {
  q1_liked: string;
  q2_frustrating: string;
  q3_missing_feature: string;
  q4_bugs: string;
  q5_suggestions: string;
}

export interface ApiFeedbackSubmission {
  id: string;
  assignment_id: string;
  student_id: string;
  student_name?: string;
  /**
   * In the instructor's overview, who answered. Only a `student` is counted: a TA, a student the roster marks
   * dropped and someone no longer in the class are not.
   */
  respondent?: 'student' | 'ta' | 'dropped' | 'left';
  q1_liked: string;
  q2_frustrating: string;
  q3_missing_feature: string;
  q4_bugs: string;
  q5_suggestions: string;
  created_at?: string;
  updated_at?: string;
}

export interface ApiFeedbackOverview {
  assignment: ApiAssignment;
  submissions: ApiFeedbackSubmission[];
  submitted_count: number;
  total_count: number;
  non_submitters: { id: string; name: string }[];
}

// ----- Messages ------------------------------------------------------------

export type ConversationType = 'dm' | 'team_ta' | 'team_instructor' | 'team_members';

export interface ApiMessageOtherUser {
  id: string;
  email: string | null;
  name: string | null;
  first_name?: string | null;
  last_name?: string | null;
  image_url?: string | null;
}

export interface ApiParticipant {
  id: string;
  role: 'member' | 'ta' | 'instructor';
  email: string | null;
  first_name?: string | null;
  last_name?: string | null;
  image_url?: string | null;
  last_read_at?: string | null;
}

export interface ApiMessagePreview {
  id: string;
  sender_id: string;
  body: string;
  created_at: string;
}

export interface ApiMessage {
  id: string;
  sender_id: string;
  body: string;
  created_at: string;
}

export interface ApiConversationSummary {
  id: string;
  type: ConversationType;
  project_id: string | null;
  team_name: string | null;
  participants: ApiParticipant[];
  /** Populated for type='dm' only. */
  other_user: ApiMessageOtherUser | null;
  last_message: ApiMessagePreview | null;
  unread_count: number;
  other_user_last_read_at: string | null;
  can_send: boolean;
  last_message_at: string | null;
}

export interface ApiContact {
  id: string;
  name: string | null;
  first_name?: string | null;
  last_name?: string | null;
  email: string | null;
  image_url?: string | null;
  role?: string | null;
}

export interface ApiNotification {
  id: string;
  /**
   * `email_undeliverable`: an invite email failed for good; `entity_id` is the class it was for.
   * `join_request_unreviewed`: a join request nobody on the team can review (no member left, or
   * none with a reviewing role) went to the class instructor; `entity_id` is the project.
   * `document_finalized`: a team the reader is a TA of handed in a document; `entity_id` is the
   * document.
   * `late_window_opened`: a late window opened, or now ends later, on an assignment of a class the
   * reader is a student in (TAs set them on TSRs only); `entity_id` is the class.
   * `scrum_master_rotation`: a sprint ended on a team the reader can change the scrum master of, and
   * the team kept its scrum master; `entity_id` is the project.
   */
  type:
    | 'join_request'
    | 'join_request_unreviewed'
    | 'join_rejected'
    | 'message'
    | 'project_created'
    | 'complete_profile'
    | 'upload_roster'
    | 'member_removed'
    | 'email_undeliverable'
    | 'document_finalized'
    | 'late_window_opened'
    | 'scrum_master_rotation'
    | 'mention';
  title: string;
  body: string;
  entity_type: string | null;
  entity_id: string | null;
  read_at: string | null;
  created_at: string;
  /** The class it happened in; null for a direct message or a profile reminder, or once deleted. */
  class: ApiNotificationRef | null;
  /** The team it is about; null when it is about no team, or once the team is deleted. */
  team: ApiNotificationRef | null;
  /** Who caused it; null where nobody is named (or the account is gone). */
  actor: ApiNotificationActor | null;
  /** The conversation a `message` is about; null for every other type, or once deleted. */
  conversation: ApiNotificationConversation | null;
  /** How many messages a `message` row stands for: its conversation's unread ones. 1 otherwise. */
  message_count: number;
}

/** A class or a team a notification names, by its current name. */
export interface ApiNotificationRef {
  id: string;
  name: string;
}

/** Who caused a notification. `name` is "" when they have none: never their email. */
export interface ApiNotificationActor {
  id: string;
  name: string;
  image_url: string | null;
}

/**
 * The conversation a message notification is about: `direct` (unnamed: the actor is the sender) or
 * `team` (its team's name, with "TAs" or "Instructor" for those channels: "Trailhead · TAs").
 */
export interface ApiNotificationConversation {
  id: string;
  kind: 'direct' | 'team';
  name: string;
}

/** GET /api/notifications: a page, newest first, and every unread notification's count. */
export interface ApiNotificationsPage {
  notifications: ApiNotification[];
  unread_count: number;
  /** Pass as `cursor` for the next page; null on the last one. */
  next_cursor: string | null;
}

// ----- Email preferences and unsubscribe -----------------------------------

/** One category of optional email and whether this account gets it (GET /api/email/preferences). */
/**
 * The signed-in user's calendar subscription link (GET /api/calendar/feed). `path` is on the API's
 * origin (`/api/calendar/<token>.ics`), null while the link is off; `last_fetched_at` is when a
 * calendar app last read it, at most hourly, null before the first time.
 */
export interface ApiCalendarFeed {
  enabled: boolean;
  path: string | null;
  last_fetched_at: string | null;
}

/** A chat service a team can connect a channel of, as the API names it. */
export type ChatProvider = 'discord' | 'slack';

/** A reminder kind a team switches on or off for its channel at a chat service. */
export type ChatToggle = 'ta_meetings' | 'team_meetings' | 'final_review' | 'deadlines' | 'sprints';

/**
 * A team's connection to one chat service (an entry of GET /api/projects/{project_id}/chat). Not
 * connected: `connected` false, `state`, `channel_url` and `connected_at` null, every toggle on.
 * `state` turns 'broken' when the service stops accepting posts for the channel, until the team
 * connects again. `sending` is whether GrepThink posts reminders to the service yet (its backend
 * setting). A webhook gives no channel name, so `channel_url` is a link to the channel.
 */
export interface ApiChatConnection {
  provider: ChatProvider;
  project_id: string;
  connected: boolean;
  state: 'active' | 'broken' | null;
  sending: boolean;
  channel_url: string | null;
  connected_at: string | null;
  toggles: Record<ChatToggle, boolean>;
}

export interface ApiEmailPreference {
  category: string;
  /** The category's name, e.g. "Deadline reminders". */
  label: string;
  description: string;
  enabled: boolean;
  /** Whether GrepThink sends this category's emails yet (its backend setting is on). */
  sending: boolean;
}

/**
 * What an unsubscribe link is for (GET /api/email/unsubscribe): `valid` is false when the backend
 * does not accept the token, and then there is no category.
 */
export interface ApiUnsubscribeInfo {
  valid: boolean;
  category?: string;
  label?: string;
}

/** The category an unsubscribe link just turned off (POST /api/email/unsubscribe). */
export interface ApiUnsubscribeResult {
  unsubscribed: boolean;
  category: string;
  label: string;
}

// ----- Staffing / Interest form -------------------------------------------

export interface ApiStaffingPeer {
  user_id: string;
  name: string | null;
  email: string | null;
}

export interface ApiStaffingRankedProject {
  id?: string;
  user_id?: string;
  class_id?: string;
  project_id: string;
  project_name: string | null;
  interest_value: number;
  interest_reason: string | null;
}

export interface ApiStaffingSubmission {
  user_id: string;
  class_id: string;
  taking_115c: boolean | null;
  previous_project_name: string | null;
  previous_project_link: string | null;
  notes: string | null;
  submitted_at: string | null;
  ranked_projects: ApiStaffingRankedProject[];
  work_with: ApiStaffingPeer[];
  dont_work_with: ApiStaffingPeer[];
}

export interface SubmitInterestFormPayload {
  taking_115c?: boolean | null;
  previous_project_name?: string | null;
  previous_project_link?: string | null;
  notes?: string | null;
  ranked_projects: Array<{
    project_id: string;
    interest_value: number;
    interest_reason?: string | null;
  }>;
  work_with: string[];
  dont_work_with: string[];
  submitted?: boolean;
}

export interface ApiStaffingProjectRank {
  project_id: string;
  project_name: string | null;
  breadth: number;
  depth: number;
  strength: number;
  num_staff: number;
  team_size: number;
  availability: number;
  breadth_rank: number;
  depth_rank: number;
  strength_rank: number;
  sum_of_ranks: number;
  total_rank: number;
}

export interface ApiStaffingAssignmentRow {
  user_id: string;
  user_name: string | null;
  user_email: string | null;
  assigned_project_id: string | null;
  assigned_project_name: string | null;
  role: string | null;
}

export interface ApiStaffingStudentAssignedProject {
  project_id: string;
  project_name: string | null;
  role: string | null;
}

export interface ApiStaffingStudent {
  user_id: string;
  user_name: string | null;
  user_email: string | null;
  submitted_at: string | null;
  taking_115c: boolean | null;
  previous_project_name: string | null;
  previous_project_link: string | null;
  notes: string | null;
  preferences: Array<{
    project_id: string;
    project_name: string | null;
    interest_value: number;
    interest_reason: string | null;
  }>;
  work_with: ApiStaffingPeer[];
  dont_work_with: ApiStaffingPeer[];
  assigned_project: ApiStaffingStudentAssignedProject | null;
}

export interface ApiStaffingPlacement {
  user_id: string;
  project_id: string;
  project_name: string | null;
  interest_value: number;
}

/** What placing a student on a team answers (POST /api/staffing/{class_id}/assign). */
export interface ApiStaffingAssignResult extends ApiProjectMembership {
  /** The class's other teams the student left; empty when they were already on this one. */
  previous_project_ids: string[];
}

// ----- Scrum board (app/scrum backend) --------------------------------------

export type ApiEstimateScale = 'linear' | 'exponential' | 'fibonacci';
export type ApiBoardStatus = 'todo' | 'in_progress' | 'done';

export interface ApiScrumMember {
  user_id: string;
  name: string;
  image_url: string | null;
  project_role: string | null;
}

export interface ApiScrumSprint {
  id: string;
  name: string;
  /** ISO date "YYYY-MM-DD". */
  starts_at: string;
  ends_at: string;
  /** Follows the dates: completed after `ends_at`, active from `starts_at` through it, else planned. */
  status: 'planned' | 'active' | 'completed';
}

export interface ApiSprintProgress {
  tasks_done: number;
  tasks_total: number;
  /** The points of the sprint's done tasks over the points of all its tasks. */
  points_done: number;
  points_total: number;
  /** The same in the tasks' whole hours; the board shows the pair in its burnup's unit. */
  hours_done: number;
  hours_total: number;
}

/** A sprint as the board lists it: with its live progress. */
export interface ApiScrumBoardSprint extends ApiScrumSprint {
  progress: ApiSprintProgress;
}

/** A task named from another task's dependencies, or in the board's task index. */
export interface ApiTaskRef {
  id: string;
  key: string;
  title: string;
  status: ApiBoardStatus;
  story_id: string;
  story_key: string;
  /** The story's sprint; null = backlog. */
  sprint_id: string | null;
}

export interface ApiScrumTask {
  id: string;
  story_id: string;
  /** Per-project human key, e.g. "T-12". */
  key: string;
  title: string;
  description_md: string | null;
  points: number | null;
  /** Whole hours, 1–15. */
  estimate_hours: number | null;
  status: ApiBoardStatus;
  reporter_id: string;
  assignee_id: string | null;
  tags: string[];
  pr_url: string | null;
  pr_provider: string | null;
  pr_state: string | null;
  moved_by: string | null;
  moved_by_name: string | null;
  moved_at: string | null;
  comment_count: number;
  /**
   * The tasks this one depends on. Only the board load fills it: single-task responses send []
   * (`mergeTaskResponse` keeps the board's).
   */
  depends_on: ApiTaskRef[];
  /** The tasks that depend on this one; filled by the board load only, as `depends_on`. */
  blocks: ApiTaskRef[];
}

export interface ApiScrumStory {
  id: string;
  /** null = backlog. */
  sprint_id: string | null;
  /** Per-project human key, e.g. "US-3". */
  key: string;
  title: string;
  description_md: string | null;
  points: number | null;
  /**
   * The board's sum of its tasks' hours, null when none has one; single-row story responses send
   * null. The web client computes its own with `storyHours` (utils/rollups.ts), which stays right
   * after an optimistic edit.
   */
  estimate_hours: number | null;
  reporter_id: string;
  assignee_id: string | null;
  /** Legacy archive flag: set ⇒ the story is in the backlog whatever its sprint_id. Read-only. */
  archived_at: string | null;
  /**
   * Its place in its sprint's list or the backlog's, 1 first; null until the team orders it (a new
   * story, or one just moved to another list), and those come last, by key (`utils/storyOrder.ts`).
   */
  rank: number | null;
  /** Short statements of what "done" means for the story, in order; at most 20, [] for none. */
  acceptance_criteria: string[];
  comment_count: number;
  tasks: ApiScrumTask[];
}

export interface ApiBurnupSeries {
  labels: string[];
  scope: number[];
  completed: number[];
  subtitle: string | null;
  /** The chart was rebuilt by an import through the connector; the board shows a note. */
  imported?: boolean;
}

/** What a burnup counts: the points of the sprint's tasks, or their whole-hour estimates. */
export type ApiScrumBurnupUnit = 'points' | 'hours';

/** What a project's board counts progress in. Projects created before hours tracking count points. */
export type ApiProgressUnit = 'points' | 'hours';

/**
 * The board's burnups, in `unit`. Scope is the sum of the sprint's task estimates in that unit,
 * completed the same over its done tasks.
 */
export interface ApiScrumBurnup {
  /**
   * The unit the board was asked for, else its default: points when every task in the sprint has
   * points, unless the project counts hours; else hours.
   */
  unit: ApiScrumBurnupUnit;
  /** The units the sprint can draw: points only when it has tasks and every one has points; hours always. */
  units_available: ApiScrumBurnupUnit[];
  /** The sprint's tasks that have no points, which keep it from a points burnup. */
  tasks_without_points: number;
  /** The selected sprint's burnup; null when there is none. */
  sprint: ApiBurnupSeries | null;
  cumulative: ApiBurnupSeries;
}

export interface ApiScrumBoard {
  project: {
    id: string;
    name: string;
    estimate_scale: ApiEstimateScale;
    /** The class's sprint count when it has a sprint schedule: the team may hold no more sprints. */
    sprint_limit?: number | null;
    /**
     * 'hours': every progress figure counts the estimated hours of done tasks, and a task needs hours
     * to leave TODO.
     */
    progress_unit: ApiProgressUnit;
  };
  ai_enabled: boolean;
  sprints: ApiScrumBoardSprint[];
  /** Sprint being viewed (null = no sprints yet / backlog only). */
  sprint_id: string | null;
  stories: ApiScrumStory[];
  backlog: ApiScrumStory[];
  burnup: ApiScrumBurnup;
  members: ApiScrumMember[];
  /** 'member' = full read/write; 'staff' = read + comments. */
  access: 'member' | 'staff';
  /**
   * Every task of the project in key order, any sprint or the backlog: the dependency picker's
   * choices.
   */
  task_index: ApiTaskRef[];
  /** An assistant can reach the MCP connector. */
  connector_ready: boolean;
  /** The team can still bring its board in, finished work included, through the connector. */
  import_window_open: boolean;
  /** The board holds stories brought in through the connector. */
  has_imported_stories: boolean;
}

/** The project page's sprint card: the sprint the board opens on, its task counts, the backlog size. */
export interface ApiScrumSummary {
  sprint: ApiScrumSprint | null;
  counts: { todo: number; in_progress: number; done: number };
  backlog_stories: number;
  /**
   * The stories not archived, in a sprint or the backlog, imported ones included: the student Home's
   * move-in invitation reads it.
   */
  story_count: number;
  /** An assistant can reach the MCP connector. */
  connector_ready: boolean;
  /** The project's progress unit. */
  progress_unit: ApiProgressUnit;
  /** Estimated hours of the sprint's done tasks, and of all its tasks. */
  hours_done: number;
  hours_total: number;
}

export interface ApiScrumComment {
  id: string;
  author_id: string;
  author_name: string;
  body_md: string;
  created_at: string;
}

export interface ApiAiDraftTask {
  title: string;
  tags: string[];
  points: number | null;
  time_estimate: string | null;
}

export interface ApiAiDraft {
  title: string | null;
  description_md: string | null;
  points: number | null;
  time_estimate: string | null;
  tasks: ApiAiDraftTask[];
}

export interface ApiScrumRepo {
  id: string;
  repo_url: string;
  provider: 'github' | 'gitlab';
  has_token: boolean;   // tokens are write-only; the API never returns them
}

/** A sprint's new name or dates. There is no status to send: it follows the dates. */
export type ApiUpdateSprintBody = Partial<Pick<ApiScrumSprint, 'name' | 'starts_at' | 'ends_at'>>;

export interface ApiCreateStoryBody {
  title: string;
  description_md?: string;
  points?: number;
  assignee_id?: string;
  /** Omit for backlog. */
  sprint_id?: string;
  /** At most 20, each 1–300 characters once trimmed; omit for none. */
  acceptance_criteria?: string[];
}

/** A list's story ids in their saved order: ranks 1 to n. */
export interface ApiStoryOrder {
  story_ids: string[];
}

export interface ApiUpdateStoryBody {
  title?: string;
  /** Explicit null clears it (an omitted key leaves it as it is). */
  description_md?: string | null;
  points?: number;
  assignee_id?: string;
  /** Explicit null moves the story to the backlog. */
  sprint_id?: string | null;
  /** The whole list, replacing the story's; [] clears it (an omitted key leaves it as it is). */
  acceptance_criteria?: string[];
}

export interface ApiCreateTaskBody {
  title: string;
  description_md?: string;
  points?: number;
  /** Whole hours, 1–15. */
  estimate_hours?: number;
  assignee_id?: string;
  tags?: string[];
}

export interface ApiUpdateTaskBody {
  title?: string;
  /** Explicit null clears it (an omitted key leaves it as it is). */
  description_md?: string | null;
  points?: number;
  /** Whole hours, 1–15; explicit null clears it. */
  estimate_hours?: number | null;
  assignee_id?: string | null;
  tags?: string[];
  /** Explicit null unlinks the PR. */
  pr_url?: string | null;
}

// ----- Project documents (app/documents backend) ----------------------------

/**
 * The documents the API serves: a sprint report per sprint, a release summary and a test plan and
 * report per project. (The database also allows a sprint plan and a release plan, refused for now.)
 */
export type ApiDocumentKind = 'sprint_report' | 'release_summary' | 'test_report';
/** Final once handed in, for good: a later save leaves it final at its finalized revision. */
export type ApiDocumentStatus = 'draft' | 'final';
/** What wrote a revision: a new document's first one, an edit; import and export are for later kinds. */
export type ApiDocumentRevisionSource = 'seed' | 'edit' | 'import' | 'export';

/** A document as its team's Documents tab and the class's list summarize it. */
export interface ApiDocumentSummary {
  id: string;
  status: ApiDocumentStatus;
  head_revision: number;
  finalized_revision: number | null;
  /** Final, and saved again after its finalized revision. */
  edited_since: boolean;
  updated_at: string;
  /** Who saved the head revision: their id, and their name as the row shows it. */
  saved_by: string | null;
  saved_by_name: string | null;
}

/** One place on a team's Documents tab: a document it can have, made (`document`) or not (null). */
export interface ApiDocumentSlot {
  kind: ApiDocumentKind;
  /** "Sprint 2 report", "Release summary", "Test plan and report". */
  title: string;
  /** A sprint report's sprint; null for a project's document. */
  sprint: ApiScrumSprint | null;
  document: ApiDocumentSummary | null;
}

/** GET /api/classes/{class_id}/documents: one row per document of the class's teams. */
export interface ApiClassDocument {
  id: string;
  kind: ApiDocumentKind;
  title: string;
  project_id: string;
  project_name: string;
  sprint_name: string | null;
  status: ApiDocumentStatus;
  head_revision: number;
  finalized_revision: number | null;
  edited_since: boolean;
  updated_at: string;
}

/**
 * GET /api/projects/{project_id}/documents/stories: a live story of the team's board, as a document's
 * story pickers and its links to the board need it. The list comes in board order: each sprint's
 * stories (sprints by start), then the backlog's.
 */
export interface ApiDocumentStory {
  id: string;
  key: string;
  title: string;
  acceptance_criteria: string[];
  /** Its sprint, or null in the backlog. */
  sprint_id: string | null;
  sprint_name: string | null;
  /** At least one task, and every task done. */
  completed: boolean;
}

export interface ApiDocumentInfo {
  id: string;
  project_id: string;
  kind: ApiDocumentKind;
  title: string;
  sprint: ApiScrumSprint | null;
  status: ApiDocumentStatus;
  head_revision: number;
  finalized_revision: number | null;
  finalized_at: string | null;
  finalized_by: string | null;
  finalized_by_name: string | null;
  edited_since: boolean;
  created_at: string;
  updated_at: string;
}

export interface ApiDocumentRevision {
  number: number;
  saved_by: string | null;
  saved_by_name: string | null;
  saved_at: string;
  source: ApiDocumentRevisionSource;
  /** When the revision was handed in (finalized); null for one that never was. Every hand-in is kept. */
  finalized_at: string | null;
}

/** A revision as the revisions list names it (no body, no snapshot). `finalized`: it was handed in. */
export interface ApiDocumentRevisionEntry extends ApiDocumentRevision {
  finalized: boolean;
}

// Bodies: what the team types. Every item carries an id the client makes (a UUID).

export interface ApiSprintAction {
  id: string;
  /** 1–200 characters. */
  action: string;
  /** At most 400 characters. */
  reason: string;
}

export interface ApiSprintReportBody {
  /** Each list holds at most 10. */
  stop: ApiSprintAction[];
  start: ApiSprintAction[];
  keep: ApiSprintAction[];
  /** Why there is nothing to stop doing (at most 600); finalize takes it in place of a stop action. */
  satisfied_note: string;
}

export type ApiKnownProblemKind = 'bug' | 'omission' | 'shortcut';

export interface ApiKnownProblem {
  id: string;
  kind: ApiKnownProblemKind;
  /** 1–400 characters. */
  text: string;
}

export interface ApiFollowUp {
  id: string;
  /** 1–300 characters. */
  text: string;
}

export interface ApiReleaseSummaryBody {
  /** At most 30 board stories, each once, in the team's order. */
  key_story_ids: string[];
  /** At most 40. */
  known_problems: ApiKnownProblem[];
  /** At most 20. */
  follow_ups: ApiFollowUp[];
}

export interface ApiTestScenario {
  id: string;
  /** 1–120 characters. */
  title: string;
  /** At most 5 board stories, each once. */
  story_ids: string[];
  /** Markdown, at most 2000 characters. */
  steps_md: string;
  /** null until the scenario has been run. */
  result: 'pass' | 'fail' | null;
  /** At most 300 characters. */
  note: string;
}

export interface ApiUnitTestEntry {
  id: string;
  /** A path or a URL, 1–300 characters. */
  location: string;
  /** At most 300 characters. */
  note: string;
  failing: boolean;
}

export interface ApiTestReportBody {
  /** At most 60. */
  scenarios: ApiTestScenario[];
  /** At most 20. */
  unit_tests: ApiUnitTestEntry[];
  /** At most 600 characters. */
  unit_tests_note: string;
}

export interface ApiDocumentBodies {
  sprint_report: ApiSprintReportBody;
  release_summary: ApiReleaseSummaryBody;
  test_report: ApiTestReportBody;
}

export type ApiDocumentBody = ApiDocumentBodies[ApiDocumentKind];

// Derived sections: what the board supplies, live on a draft and frozen on a finalized revision.

/**
 * A story of a sprint report: its key and title as they are now, and its points and hours (the sum of
 * its tasks' estimates, null when none has one) as the sprint ended. A story deleted since is left out.
 */
export interface ApiDocumentStoryLine {
  id: string;
  key: string;
  title: string;
  points: number | null;
  hours: number | null;
}

/** A task finished after its sprint ended. */
export interface ApiSprintReportLateTask {
  id: string;
  /** Its story's key, as it is now. */
  story_key: string;
  title: string;
  hours: number | null;
  /** The day (YYYY-MM-DD, at the school) of its latest move to done. */
  done_on: string;
}

/**
 * What the team finished after the sprint ended, among the stories it ended with that are still in it (a
 * story moved to another sprint shows in that sprint's report). None of it counts in the sprint's numbers
 * or rates. Empty while the sprint runs.
 */
export interface ApiSprintReportAfterSprint {
  /** Stories the sprint ended with unfinished that are completed now, as they are now. */
  stories: ApiDocumentStoryLine[];
  /**
   * The tasks of those stories, and of the ones the sprint ended with completed, that are done now and
   * were last moved to done after its last day: by that day, then the stories' order. At most 100; a
   * task with no recorded move to done is left out.
   */
  tasks: ApiSprintReportLateTask[];
  /** The estimate hours of every such task, listed or not. */
  hours: number;
}

export interface ApiSprintReportDerived {
  /**
   * The sprint's stories as it ended: completed ones (a task, every task done), then the others, each
   * in board order. See `as_of`.
   */
  completed: ApiDocumentStoryLine[];
  not_completed: ApiDocumentStoryLine[];
  /**
   * The saved day (YYYY-MM-DD) the stories come from: the last one on or before the sprint's end that
   * recorded them. "now" when none did, and the board as it is now stands in.
   */
  as_of: string;
  stories_completed: number;
  /**
   * The hours in the completed stories (their tasks' estimates as the sprint ended). An unfinished
   * story adds nothing here: its hours count in the sprint where it is completed. The burnup counts
   * every done task, so its last point can be higher.
   */
  hours_completed: number;
  /** The sprint's length, both end days counted. */
  days: number;
  stories_per_day: number;
  hours_per_day: number;
  /** The same rates over this sprint and every earlier one, each as it ended (stories, then hours, over all their days). */
  to_date: { sprints_counted: number; stories_per_day: number; hours_per_day: number };
  /** What was finished after the sprint ended, outside its numbers; null when the board now stands in (`as_of` "now"). */
  after_sprint: ApiSprintReportAfterSprint | null;
  /** The sprint's burnup in the unit the board opens it in; days nobody saved are replayed from the task moves. */
  burnup: { unit: ApiScrumBurnupUnit; labels: string[]; scope: number[]; completed: number[] };
}

export interface ApiReleaseSummaryDerived {
  /** In the body's order. */
  key_stories: (
    | { id: string; key: string; title: string; acceptance_criteria: string[]; completed: boolean; missing?: never }
    | { id: string; missing: true }
  )[];
  /** The sprints' unfinished stories, sprint by sprint, then the backlog's; each list in board order. */
  backlog: { id: string; key: string; title: string; points: number | null; in_sprint: string | null }[];
}

/** A story the scenarios name, with its criteria; `missing` when it is no longer on the board. */
export type ApiTestReportStory =
  | { key: string; title: string; acceptance_criteria: string[]; missing?: never }
  | { missing: true };

export interface ApiTestReportDerived {
  /** Each story the scenarios name, once, by its id. */
  stories: Record<string, ApiTestReportStory>;
  /** Each scenario's stories, by id, in its order. */
  scenarios: { id: string; story_ids: string[] }[];
  /** The team's repository URLs, as suggestions for unit-test locations. */
  repositories: string[];
  /** Stories with criteria that no scenario covers, in board order. */
  uncovered: { id: string; key: string; title: string }[];
}

export interface ApiDocumentDerivedSections {
  sprint_report: ApiSprintReportDerived;
  release_summary: ApiReleaseSummaryDerived;
  test_report: ApiTestReportDerived;
}

/**
 * GET /api/documents/{document_id}: one document at one revision. A member reads the head by default,
 * staff the finalized revision of a final document. `derived` is the revision's snapshot when it was
 * handed in, whichever hand-in is the latest (`derived_frozen`), else the board now.
 * `ApiProjectDocument<'sprint_report'>` names one kind's body and derived sections.
 */
export interface ApiProjectDocument<K extends ApiDocumentKind = ApiDocumentKind> {
  document: ApiDocumentInfo & { kind: K };
  revision: ApiDocumentRevision;
  body: ApiDocumentBodies[K];
  derived: ApiDocumentDerivedSections[K];
  derived_frozen: boolean;
  access: 'member' | 'staff';
  can_write: boolean;
  /** The caller is the team's Scrum Master, Product Owner, owner or admin. */
  can_finalize: boolean;
}

/** PUT /api/documents/{document_id}: the new revision, and the one it replaced unseen, if any. */
export interface ApiDocumentSaved {
  revision: number;
  overwrote: { number: number; by: string | null; by_name: string | null } | null;
}

// ── Analytics (GET /api/analytics/scope and /api/analytics/dashboard) ─────────────────────────────
export type AnalyticsRangePreset = '7d' | '30d' | '90d' | 'class' | 'all' | 'custom';
export type AnalyticsBoardStatus = 'todo' | 'in_progress' | 'done';
export type AnalyticsTimelinessBucket = 'early' | 'on_time' | 'late' | 'missing' | 'not_due';
/** A client-side toggle on the scrum card, never a request parameter. */
export type AnalyticsUnit = 'count' | 'points';

export interface ApiAnalyticsScopeClass {
  id: string;
  name: string;
  term: string | null;
  start_date: string | null;
  /** "CSE 115A · Fall 2026" — the name, and the term when there is one. */
  label: string;
}
export interface ApiAnalyticsScopeInstitution {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  access: 'maintainer' | 'instructor';
  classes: ApiAnalyticsScopeClass[];
}
export interface ApiAnalyticsScope {
  institutions: ApiAnalyticsScopeInstitution[];
}

export interface ApiAnalyticsOverview {
  active_classes: number | null;
  teams: number | null;
  students: number | null;
  active_users_7d: number | null;
  messages: number | null;
  stories_created: number | null;
  tasks_created: number | null;
  story_points_created: number | null;
  task_points_created: number | null;
  on_time_rate: number | null;
  /** `team_messages` (team channels only) is the class view's Messages tile; `messages` adds the school-wide DMs. */
  deltas: Partial<Record<'messages' | 'team_messages' | 'stories_created' | 'tasks_created' | 'on_time_rate' | 'active_users_7d', number | null>>;
  /** Weekly totals of complete weeks from the nightly rollup, oldest first, up to 12 points; absent before the first rollup. */
  trends: Partial<Record<'messages' | 'team_messages' | 'tasks_created', number[]>>;
}
export interface ApiAnalyticsConversations {
  total: number | null;
  team_members: number | null;
  dm: number | null;
  weekly: { week_start: string; team_members: number; dm: number }[];
  excluded: string[];
}
export interface ApiAnalyticsSprintRow {
  ordinal: number;
  label: string;
  teams: number;
  todo: number;
  in_progress: number;
  done: number;
  points_todo: number;
  points_in_progress: number;
  points_done: number;
}
export interface ApiAnalyticsScrum {
  live_as_of: string;
  stories_created: number | null;
  tasks_created: number | null;
  story_points_created: number | null;
  task_points_created: number | null;
  by_sprint: ApiAnalyticsSprintRow[];
  chars: { entity: 'task' | 'story'; ordinal: number | null; label: string; n: number; median: number }[];
}
export interface ApiAnalyticsTimeliness {
  on_time_rate: number | null;
  expected: number;
  late: number;
  missing: number;
  edited_late: number;
  bucket_order: AnalyticsTimelinessBucket[];
  rows: unknown[];
}
export interface ApiAnalyticsTrendPanel {
  key: 'team_messages_per_team' | 'tasks_per_team' | 'points_done_per_team' | 'on_time_rate';
  title: string;
  unit: string;
  current: { week_start: string; value: number | null }[];
  previous: { week_start: string; value: number | null }[] | null;
}
export interface ApiAnalyticsTrends {
  as_of: string | null;
  panels: ApiAnalyticsTrendPanel[];
}
export interface ApiAnalyticsBreakdownRow {
  id: string;
  name: string;
  kind: 'row' | 'folded';
  teams?: number | null;
  students?: number | null;
  members?: number | null;
  team_messages: number | null;
  stories: number | null;
  tasks: number | null;
  points_done_rate: number | null;
  on_time_rate: number | null;
  missing: number;
  href?: string | null;
}
export interface ApiAnalyticsBreakdown {
  kind: 'class' | 'team';
  rows: ApiAnalyticsBreakdownRow[];
}
export type AnalyticsSection = 'overview' | 'conversations' | 'scrum' | 'timeliness' | 'trends' | 'breakdown';
export interface ApiAnalyticsDashboard {
  meta: {
    institution: { id: string; name: string; slug: string; timezone: string };
    class: { id: string; label: string } | null;
    range: { preset: AnalyticsRangePreset; from: string; to: string; previous_from: string | null; previous_to: string | null };
    generated_at: string;
    cached: boolean;
    k_anonymity: number;
    rollup_as_of: string | null;
  };
  overview: ApiAnalyticsOverview;
  conversations: ApiAnalyticsConversations;
  scrum: ApiAnalyticsScrum;
  timeliness: ApiAnalyticsTimeliness;
  trends: ApiAnalyticsTrends;
  breakdown: ApiAnalyticsBreakdown;
  failures: AnalyticsSection[];
}
export interface AnalyticsDashboardQuery {
  institution_id: string;
  class_id?: string | null;
  window: AnalyticsRangePreset;
  /** ISO dates, only sent with `window: 'custom'`. */
  from?: string | null;
  to?: string | null;
  fresh?: boolean;
}

// ----- Global search (⌘K) -----------------------------------------------------

export type ApiSearchItemType =
  | 'person'
  | 'project'
  | 'task'
  | 'story'
  | 'conversation'
  | 'class'
  | 'assignment';

/** One thing the palette can open. Only `id`, `type`, `title`, `href` are always set. */
export interface ApiSearchItem {
  id: string;
  type: ApiSearchItemType;
  title: string;
  /** The route, computed server-side from the caller's role in the item's class. */
  href: string;
  /** 'GT-12' / 'US-4'; an exact key match ranks first. */
  key?: string | null;
  /** The context line, already assembled. */
  subtitle?: string | null;
  /** Extra match terms: a person's email, a channel's kind. */
  keywords?: string[] | null;
  project_id?: string | null;
  class_id?: string | null;
  status?: 'todo' | 'in_progress' | 'done' | null;
  tags?: string[] | null;
  points?: number | null;
  sprint?: string | null;
  due_at?: string | null;
  unread?: number | null;
  last_message_at?: string | null;
  same_project?: boolean | null;
  updated_at?: string | null;
}

export interface ApiSearchIndex {
  items: ApiSearchItem[];
  generated_at: string;
}

/** A connected app's sign-in request, as the consent page shows it (GET /api/mcp/authorizations/{id}). */
export interface ApiMcpAuthorization {
  app_name: string;
  /** Where the app sends the student back: the only hint of who registered it. */
  redirect_host: string;
}

/** An app the student allowed to use their scrum boards (GET /api/mcp/connections). */
export interface ApiMcpConnection {
  client_id: string;
  app_name: string;
  connected_at: string;
  last_used_at: string | null;
}

/** The caller's role in the class, which decides what their schedule holds. */
export type ApiScheduleLens = 'student' | 'ta' | 'instructor';

/** Someone a schedule item names: a TA meeting's TA, a team meeting's organizer, an office hours host, a reviewer. */
export interface ApiSchedulePerson {
  id: string;
  name: string;
  avatar_url: string | null;
  /** The caller. */
  you: boolean;
  /** "TA" or "Organizer"; an office hours host is "TA" or "Instructor". */
  role?: string;
  /** Final reviews: the Home TA or the Review TA. */
  slot?: 'home' | 'review';
}

/**
 * One item of GET /api/schedule. Instants are ISO strings with an offset; an all-day item (a sprint
 * edge) carries its school calendar day in `date`, and starts at midnight in the school's zone. Which keys a kind carries is in the comments.
 */
export interface ApiScheduleItem {
  id: string;
  kind: 'ta_meeting' | 'meeting' | 'final_review' | 'office_hours' | 'deadline' | 'sprint';
  title: string;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  /** An all-day item's day in the school's calendar ('YYYY-MM-DD'): list it under this date, never under `starts_at` read in another zone. */
  date?: string;
  project_id?: string;
  team_name?: string | null;
  location?: string | null;
  zoom_url?: string | null;
  /** ta_meeting (its TA), meeting (its organizer) and office_hours (its host). */
  host?: ApiSchedulePerson | null;
  /** final_review: the Home TA, then the Review TA, each once known. */
  reviewers?: ApiSchedulePerson[];
  /** ta_meeting and office_hours: "Weekly · Tue". */
  recurrence_label?: string;
  /** ta_meeting, when the class meets more than once a week. */
  meeting_index?: number;
  meetings_per_week?: number;
  /** ta_meeting: the caller's own status (a member) or the team's tally (the TA who runs it), as recorded so far. */
  attendance?: 'present' | 'late' | 'absent' | 'unmarked' | { present: number; total: number };
  /** meeting and office_hours */
  note?: string | null;
  scope?: 'team' | 'class';
  /** deadline */
  assignment_id?: string;
  assignment_type?: string | null;
  /** sprint */
  sprint?: { name: string; edge: 'start' | 'end' };
  /** office_hours: the slot this occurrence belongs to. */
  office_hour_id?: string;
  /** office_hours: present, as 'cancelled', only on a week the host called off. */
  status?: 'cancelled';
}

/** GET /api/schedule?class_id=&from=&to= */
export interface ApiSchedule {
  lens: ApiScheduleLens;
  items: ApiScheduleItem[];
}

export type ApiWeekday = 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday';

/** One meeting of a weekly office hours slot, from today on. */
export interface ApiOfficeHoursOccurrence {
  /** The school's calendar day ('YYYY-MM-DD'). */
  day: string;
  starts_at: string;
  ends_at: string;
  cancelled: boolean;
}

/** A weekly office hours slot: GET /api/classes/:classId/office-hours lists them; a write answers one. */
export interface ApiOfficeHours {
  id: string;
  class_id: string;
  /** Its host; role "TA" or "Instructor". */
  host: ApiSchedulePerson | null;
  day_of_week: ApiWeekday;
  /** Campus time (the school's zone), 'HH:MM'. */
  start_time: string;
  duration_minutes: number;
  location: string | null;
  zoom_url: string | null;
  note: string | null;
  /** The days called off from today on. */
  cancelled_days: string[];
  /** Its meetings from today through the term's last day. */
  occurrences: ApiOfficeHoursOccurrence[];
  updated_at: string | null;
}

/** POST /api/classes/:classId/office-hours, and (any subset) PATCH /api/office-hours/:id. */
export interface OfficeHoursInput {
  day_of_week: ApiWeekday;
  /** 'HH:MM', campus time. */
  start_time: string;
  duration_minutes: number;
  location: string | null;
  zoom_url: string | null;
  note: string | null;
}

// Forms

/** What a form is for: the class's final review, or one custom assignment. */
/** `project_description`: the class's description template, the prompts of Create Project. */
export type ApiFormUse = 'final_review' | 'assignment' | 'project_description';
export type ApiFormRole = 'meeting_ta' | 'review_ta' | 'instructor';
export type ApiFormSource =
  | 'sprint_report'
  | 'release_summary'
  | 'test_report'
  | 'burnup'
  | 'attendance'
  | 'repositories';

export interface ApiFormOption {
  id: string;
  label: string;
}

interface ApiFormNumberSettings {
  /** Null in a draft while the field is empty; never in a published block. */
  min: number | null;
  max: number | null;
  step: 1 | 0.5 | 0.1;
  unit: string;
}

interface ApiFormChoiceSettings {
  options: ApiFormOption[];
  /** Several may be picked. */
  multiple: boolean;
}

/** Any question. A draft's question keeps the settings of a kind it used to have; publishing drops them. */
interface ApiFormQuestion extends Partial<ApiFormNumberSettings>, Partial<ApiFormChoiceSettings> {
  id: string;
  question: string;
  guidelines_md: string;
  placeholder?: string;
  required: boolean;
  asked: 'once' | 'each_member';
  /** A review form's only: who answers, never empty. */
  answered_by?: ApiFormRole[];
  /** A review form's only: what students read before the review. */
  team_note_md?: string;
}

/** One block of a form, told apart by `kind`. Its id never changes: answers are stored by it. */
export type ApiFormBlock =
  | { id: string; kind: 'section'; title: string; intro_md: string }
  | (ApiFormQuestion & { kind: 'short_answer' | 'long_answer' })
  | (ApiFormQuestion & ApiFormNumberSettings & { kind: 'number' })
  | (ApiFormQuestion & ApiFormChoiceSettings & { kind: 'choice' })
  | { id: string; kind: 'text'; body_md: string }
  | { id: string; kind: 'evidence'; source: ApiFormSource };

/** A form as its instructor edits it: GET /api/forms/:id, and what creating and publishing answer. */
export interface ApiForm {
  id: string;
  class_id: string;
  use: ApiFormUse;
  assignment_id: string | null;
  title: string;
  /** 'template:<key>', 'form:<id>', 'outline' or 'blank'. */
  started_from: string;
  /** An assignment's form only. */
  filled_in_by: 'each_student' | 'team' | null;
  /** "Show to students", on a review form. */
  team_page_on: boolean;
  status: 'draft' | 'published';
  version: number | null;
  published_at: string | null;
  /** Goes up with every write of the draft; the next write names it. */
  rev: number;
  saved_at: string | null;
  /** The draft. */
  blocks: ApiFormBlock[];
  /** What people use now; null until the first publish. */
  published_blocks: ApiFormBlock[] | null;
  /** Of the class's teams (or students) as it is now; zero `projects` on a description template, which keeps no answers. */
  answers: { answered: number; total: number; unit: 'teams' | 'students' | 'projects' };
  /** How many answered each block, earlier versions of it included. */
  answers_by_block: Record<string, number>;
}

/** A row of GET /api/classes/:classId/forms. */
export interface ApiFormSummary {
  id: string;
  use: ApiFormUse;
  title: string;
  status: 'draft' | 'published';
  version: number | null;
  /** Published, and its draft differs from what is published. */
  has_changes: boolean;
  assignment_id: string | null;
  saved_at: string | null;
}

/** What a new form can start from: GET /api/classes/:classId/form-starts. */
export interface ApiFormStart {
  /** A template's key, a form's id, or 'blank'. */
  id: string;
  from: 'grepthink' | 'own' | 'blank';
  title: string;
  about: string | null;
  /** The class an own form is of. */
  class_label: string | null;
  sections: number;
  questions: number;
  section_names: string[];
}

/** POST /api/classes/:classId/forms. */
export interface CreateFormInput {
  use: ApiFormUse;
  /** An assignment's form only, and required there. */
  assignment_id?: string;
  start:
    | { from: 'template' | 'form'; id: string }
    | { from: 'outline'; blocks: ApiFormBlock[] }
    | { from: 'blank' };
  title?: string;
}

/** PUT /api/forms/:id/draft. */
export interface SaveFormDraftInput {
  rev: number;
  title: string;
  blocks: ApiFormBlock[];
  /** An assignment's form, until its first publish. */
  filled_in_by?: 'each_student' | 'team';
}

/** One entry of the `detail` a refused publish (422) answers with. */
export interface ApiFormPublishError {
  /** Null for the error of the form itself. */
  block_id: string | null;
  field: string;
  message: string;
}

export interface ApiFormAnswer {
  block_id: string;
  /** Who answered on a review form; null on an assignment's answers. */
  role: ApiFormRole | null;
  /** The team member it is about, on a question asked for each one. */
  subject_id: string | null;
  value: string | number | string[] | null;
  version: number;
  updated_by: string | null;
  updated_at: string;
}

/** An answer to a question that has changed since, or about someone who left the team, with the block as it was asked. */
export type ApiEarlierAnswer = ApiFormAnswer & { block: ApiFormBlock };

// the description template in use

interface ApiProjectPrompt {
  id: string;
  question: string;
  guidelines_md: string;
  required: boolean;
}

/** One block of a description template, as whoever creates a project reads it. */
export type ApiProjectTemplateBlock =
  | { id: string; kind: 'section'; title: string; intro_md: string }
  | (ApiProjectPrompt & { kind: 'short_answer' | 'long_answer'; placeholder: string })
  | (ApiProjectPrompt & ApiFormChoiceSettings & { kind: 'choice' })
  | { id: string; kind: 'text'; body_md: string };

/** What Create Project asks in a class: GET /api/classes/:classId/project-template. */
export interface ApiProjectTemplate {
  /** Null for GrepThink's own, while the class has none published. */
  version: number | null;
  title: string;
  blocks: ApiProjectTemplateBlock[];
}

// the review form in use

/** A team's review form with every role's answers: GET /api/projects/:projectId/review-form. */
export interface ApiReviewForm {
  /** As it is published; null while the class has none in use. */
  form: { id: string; title: string; version: number; blocks: ApiFormBlock[] } | null;
  /**
   * `ta`: a TA of the class with no part in this team, who reads everything and may answer nothing. Someone who
   * is both of the team's TAs is `meeting_ta` here, and may answer as `review_ta` too.
   */
  viewer_role: ApiFormRole | 'ta';
  /** The team's members, then anyone else an answer is about. */
  people: { user_id: string; name: string; on_team: boolean }[];
  answers: ApiFormAnswer[];
  /** Given under a version whose question has changed since, or about someone who left the team. */
  earlier: ApiEarlierAnswer[];
}

/** PUT /api/projects/:projectId/review-form/answers: only what changed, at most 200. */
export interface SaveReviewAnswersInput {
  /** The version of the form on screen. */
  version: number;
  answers: {
    block_id: string;
    role: ApiFormRole;
    /** Null on a question asked once, a member of the team on one asked for each. */
    subject_id: string | null;
    /** Null clears the answer. */
    value: ApiFormAnswer['value'];
  }[];
}

export interface ApiDocumentEvidence {
  state: 'none' | 'draft' | 'final';
  updated_at: string | null;
  finalized_at: string | null;
  document_id: string | null;
}

/** The newest sprint that has a report; `made` of the project's `sprints` have one. */
export interface ApiSprintReportEvidence extends ApiDocumentEvidence {
  sprint_name: string | null;
  made: number;
  sprints: number;
}

/** The report's scenarios. Null while none has been run; one that has not been run has not passed. */
export interface ApiTestReportEvidence extends ApiDocumentEvidence {
  tests_passed: number | null;
  tests_total: number | null;
}

/** The sprint the board opens on, in the unit it opens in. `none` before the first one starts. */
export interface ApiBurnupEvidence {
  state: 'none' | 'data';
  sprint: { name: string; starts_at: string; ends_at: string } | null;
  unit: 'points' | 'hours';
  done: number;
  total: number;
  /** The days that were saved, oldest first: there can be gaps. */
  days: { day: string; scope: number; completed: number }[];
}

/** Weekly TA meetings. Withheld from everyone but the instructor and the team's Meeting TA. */
export type ApiAttendanceEvidence =
  | { state: 'withheld' }
  | {
      state: 'none' | 'data';
      meetings: number;
      by_member: { user_id: string; present: number; late: number; absent: number }[];
    };

export interface ApiRepositoriesEvidence {
  state: 'none' | 'data';
  repos: { repo_url: string; provider: 'github' | 'gitlab' }[];
}

/** GET /api/projects/:projectId/evidence: the sources that were asked for. */
export interface ApiEvidenceMap {
  sprint_report?: ApiSprintReportEvidence;
  release_summary?: ApiDocumentEvidence;
  test_report?: ApiTestReportEvidence;
  burnup?: ApiBurnupEvidence;
  attendance?: ApiAttendanceEvidence;
  repositories?: ApiRepositoriesEvidence;
}

/** "How you'll be reviewed": the published questions that have a note for the team, under their sections. */
export interface ApiReviewGuide {
  title: string;
  /** A null title: questions before the form's first section. */
  sections: { title: string | null; items: { question: string; note_md: string }[] }[];
}

// custom assignments

/** A team member a question is asked about, or who submitted. */
export interface ApiFormPerson {
  user_id: string;
  name: string;
}

/**
 * Where one submission of a custom assignment goes: one of the student's teams, or no team for a student
 * on none (`people` is then empty, and nothing asked for each member is asked).
 */
export interface ApiFormPlace {
  project_id: string | null;
  project_name: string | null;
  /** Who "for each team member" is: the teammates, and the student too on a form filled in one per team. */
  people: ApiFormPerson[];
  /** The first time; null until it is submitted. */
  submitted_at: string | null;
  updated_at: string | null;
  /** The last to submit it. */
  submitted_by: ApiFormPerson | null;
  answers: ApiFormAnswer[];
  /** Read only. Those about someone who left the team are here too, and `subject_name` names them. */
  earlier: (ApiEarlierAnswer & { subject_name: string | null })[];
}

/** A published form as whoever fills it in reads it. */
export interface ApiPublishedForm {
  id: string;
  title: string;
  version: number;
  filled_in_by: 'each_student' | 'team';
  blocks: ApiFormBlock[];
}

/** GET /api/assignments/:id/form. */
export interface ApiAssignmentForm {
  form: ApiPublishedForm;
  window: { open_date: string | null; close_date: string | null; due_at: string | null; accept_until: string | null };
  /** True for a student of the class, whatever the window; false for the instructor and a TA. */
  can_submit: boolean;
  /** A student's only. Empty for a student on no team when the form is filled in one per team. */
  places: ApiFormPlace[];
}

/** PUT /api/assignments/:id/form/submission: every answer of one place. What is left out is cleared. */
export interface SubmitAssignmentFormInput {
  /** Null only for a student on no team. */
  project_id: string | null;
  /** The version of the form that was answered. */
  version: number;
  answers: { block_id: string; subject_id: string | null; value: ApiFormAnswer['value'] }[];
}

/** One entry of the `detail` a submission with a required question left empty (422) answers with. */
export interface ApiFormMissingAnswer {
  block_id: string;
  subject_id: string | null;
  message: string;
}

export interface ApiFormSubmissionRow {
  project_id: string | null;
  project_name: string | null;
  /** The student; null on a form filled in one per team. */
  respondent: ApiFormPerson | null;
  /** Who its answers are about, on the team still or not. */
  people: ApiFormPerson[];
  submitted_at: string;
  updated_at: string;
  /** First submitted at or after the deadline. */
  late: boolean;
  version: number;
  answers: ApiFormAnswer[];
  earlier: ApiEarlierAnswer[];
}

/** GET /api/assignments/:id/form/submissions (the class instructor). */
export interface ApiFormSubmissions {
  /** Null until the form is published. */
  form: ApiPublishedForm | null;
  /** By team, then by name. */
  submissions: ApiFormSubmissionRow[];
  /** Students, once per team of theirs; on a form filled in one per team, teams. Empty while a draft. */
  not_submitted: (Partial<ApiFormPerson> & { project_id: string | null; project_name: string | null })[];
  /** Of `total_count`: the class's students, or its teams with a student on them. */
  submitted_count: number;
  total_count: number;
}
