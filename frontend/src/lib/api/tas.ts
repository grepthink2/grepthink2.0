/** TAs, team meetings, attendance and final reviews: endpoint methods spread into the `api` object in lib/api.ts. */
import { apiRequest } from './client';
import type {
  ApiAssignment,
  ApiClass,
  ApiClassTA,
  ApiClassTa,
  ApiFinalReviewDetail,
  ApiFinalReviewNotes,
  ApiFinalReviewSchedule,
  ApiProjectMeetingSlot,
  ApiProjectTA,
  ApiReviewSlotBooking,
  ApiReviewSlots,
  ApiTAMeetingSchedule,
  ApiTeamAttendance,
  EnrollmentRole,
  FinalReviewScoreEntry,
  FinalReviewScoreRole,
} from './types';

/** Build the ?week=&meeting= query for the TA-schedule endpoints. */
function scheduleQuery(week?: number, meeting?: number): string {
  const p = new URLSearchParams();
  if (week != null) p.set('week', String(week));
  // Send meeting only when explicitly chosen; omit it so the server defaults to
  // the current/next meeting for the week.
  if (meeting != null) p.set('meeting', String(meeting));
  const q = p.toString();
  return q ? `?${q}` : '';
}

export const tasApi = {

  // ----- Teaching Assistants (TAs) -----------------------------------------

  /** Instructor: list a class's TAs with the projects they oversee. */
  getClassTAs: async (classId: string) => {
    return apiRequest<{ tas: ApiClassTA[] }>(`/api/tas/classes/${classId}`);
  },

  /** Instructor: promote an enrolled student to TA. */
  promoteToTA: async (classId: string, userId: string) => {
    return apiRequest<{ message: string; user_id: string }>(
      `/api/tas/classes/${classId}/promote`,
      { method: 'POST', body: JSON.stringify({ user_id: userId }) },
    );
  },

  /** Instructor: demote a TA back to a regular student (which also withdraws their late-window permission). */
  demoteTA: async (classId: string, userId: string) => {
    return apiRequest<{ user_id: string; enrollment_role: 'student' }>(
      `/api/tas/classes/${classId}/demote`,
      { method: 'POST', body: JSON.stringify({ user_id: userId }) },
    );
  },

  /**
   * Instructor: let a TA of the class set, move or remove the late window of its TSR assignments
   * (canExtend = true), or stop them (PATCH /api/tas/classes/:classId/tas/:userId).
   */
  setTALateWindowPermission: async (
    classId: string,
    userId: string,
    canExtend: boolean,
  ): Promise<{ user_id: string; can_extend_deadlines: boolean }> => {
    return apiRequest<{ user_id: string; can_extend_deadlines: boolean }>(
      `/api/tas/classes/${classId}/tas/${userId}`,
      { method: 'PATCH', body: JSON.stringify({ can_extend_deadlines: canExtend }) },
    );
  },

  /** The current user's class-level role: 'instructor' | 'ta' | 'student' | null. */
  getMyEnrollmentRole: async (classId: string) => {
    return apiRequest<{ enrollment_role: 'instructor' | EnrollmentRole | null }>(
      `/api/tas/classes/${classId}/my-role`,
    );
  },

  // ----- TA meeting schedule + attendance (app/attendance backend) ----------

  /** Instructor: weekly schedule of every team's meeting slot + attendance. */
  getTAMeetingSchedule: async (classId: string, week?: number, meeting?: number) => {
    return apiRequest<ApiTAMeetingSchedule>(`/api/classes/${classId}/ta-schedule${scheduleQuery(week, meeting)}`);
  },

  /** TA: only the teams assigned to me in this class + week. */
  getMyAssignedTeams: async (classId: string, week?: number, meeting?: number) => {
    return apiRequest<ApiTAMeetingSchedule>(`/api/classes/${classId}/ta-schedule/mine${scheduleQuery(week, meeting)}`);
  },

  /** Student: my own team's meeting slot + my own attendance for the week. */
  getMyTeamSchedule: async (classId: string, week?: number, meeting?: number) => {
    return apiRequest<ApiTAMeetingSchedule>(`/api/classes/${classId}/ta-schedule/my-team${scheduleQuery(week, meeting)}`);
  },

  /** Roster + statuses for one team's check-in panel (week + meeting scoped). */
  getTeamAttendance: async (projectId: string, week: number, meeting = 1) => {
    return apiRequest<ApiTeamAttendance>(`/api/projects/${projectId}/attendance?week=${week}&meeting=${meeting}`);
  },

  /** Mark one person present/late/absent for a (project, week, meeting). */
  upsertAttendance: async (
    projectId: string,
    week: number,
    personId: string,
    status: 'present' | 'late' | 'absent',
    meetingInWeek = 1,
  ) => {
    return apiRequest<{ message: string; record: unknown }>(
      `/api/projects/${projectId}/attendance`,
      {
        method: 'PUT',
        body: JSON.stringify({ week_number: week, meeting_in_week: meetingInWeek, person_id: personId, status }),
      },
    );
  },

  /** Mark every team member present for a (project, week, meeting). */
  markAllPresent: async (projectId: string, week: number, meetingInWeek = 1) => {
    return apiRequest<{ message: string; records: unknown[] }>(
      `/api/projects/${projectId}/attendance/mark-all-present`,
      { method: 'POST', body: JSON.stringify({ week_number: week, meeting_in_week: meetingInWeek }) },
    );
  },

  /** Instructor: set how many TA meetings/week + per-meeting duration for a class. */
  setMeetingCadence: async (
    classId: string,
    data: { meetings_per_week?: number; meeting_duration_minutes?: number },
  ) => {
    return apiRequest<{ message: string; class: ApiClass }>(
      `/api/classes/${classId}/meeting-cadence`,
      { method: 'PATCH', body: JSON.stringify(data) },
    );
  },

  /**
   * Set a team's weekly TA meeting slot (day/time/Zoom) for a given meeting-in-week
   * (PATCH /api/projects/:id/meeting); answers the slot. A link that is not a full http(s)
   * address is a 422. A team's own meetings are projectsApi's *ProjectMeeting(s).
   */
  updateProjectMeetingSlot: async (
    projectId: string,
    data: { meeting_in_week?: number; zoom_url?: string | null; meeting_day?: string | null; meeting_time?: string | null },
  ): Promise<ApiProjectMeetingSlot> => {
    const res = await apiRequest<ApiProjectMeetingSlot | { message: string; meeting: ApiProjectMeetingSlot }>(
      `/api/projects/${projectId}/meeting`,
      { method: 'PATCH', body: JSON.stringify(data) },
    );
    // An older backend answers {message, meeting}.
    return 'meeting' in res ? res.meeting : res;
  },

  /** Instructor: enrolled students with their class-TA flag (attendance UI). */
  getClassTaRoster: async (classId: string) => {
    return apiRequest<{ tas: ApiClassTa[] }>(`/api/classes/${classId}/tas`);
  },

  /** Instructor: designate (isTa=true) or remove (isTa=false) a class TA. */
  setClassTA: async (classId: string, userId: string, isTa: boolean) => {
    return apiRequest<{ message: string; user_id: string; is_ta: boolean }>(
      `/api/classes/${classId}/tas`,
      { method: 'POST', body: JSON.stringify({ user_id: userId, is_ta: isTa }) },
    );
  },

  /** Instructor: assign (taId) or clear (null) the TA for a project. */
  assignProjectTA: async (projectId: string, taId: string | null) => {
    return apiRequest<{ message: string; project_id: string; assigned_ta_id: string | null }>(
      `/api/projects/${projectId}/assign-ta`,
      { method: 'POST', body: JSON.stringify({ ta_id: taId }) },
    );
  },

  /** TA: the projects they oversee plus the class's TSR assignments, each with its deadline and late window. */
  getTAReviewTargets: async (classId: string) => {
    return apiRequest<{
      projects: { id: string; name: string | null }[];
      assignments: ApiAssignment[];
      /** The caller may set, move or remove the late window of these assignments. */
      can_extend_deadlines: boolean;
    }>(`/api/tas/classes/${classId}/review-targets`);
  },

  /** TAs assigned to a project (instructor or any class member). */
  getProjectTAs: async (projectId: string) => {
    return apiRequest<{ tas: ApiProjectTA[] }>(`/api/tas/projects/${projectId}`);
  },

  // ----- Final Reviews (end-of-quarter review schedule) ---------------------

  /** Instructor/TA: the class's full final-review schedule + viewer's count. */
  getFinalReviewSchedule: async (classId: string) => {
    return apiRequest<ApiFinalReviewSchedule>(`/api/tas/classes/${classId}/final-reviews`);
  },

  /** Instructor: open or close the class's review sign-up window. */
  setReviewWindow: async (classId: string, open: boolean) => {
    return apiRequest<{ message: string; class_id: string; review_period_open: boolean }>(
      `/api/tas/classes/${classId}/review-window`,
      { method: 'POST', body: JSON.stringify({ open }) },
    );
  },

  /** Instructor: set (or clear, with null) the class's shared review Zoom room. */
  setReviewZoom: async (classId: string, zoomUrl: string | null) => {
    return apiRequest<{ message: string; class_id: string; review_zoom_url: string | null }>(
      `/api/tas/classes/${classId}/review-zoom`,
      { method: 'POST', body: JSON.stringify({ zoom_url: zoomUrl }) },
    );
  },

  // A team's review time comes only from the slot it books: the instructor posts
  // slots; the team's Product Owner books, moves or releases one while sign-ups
  // are open; the instructor places or releases any team at any time.

  /** Any class member: every slot with the team that booked it, plus the caller's own team. */
  getReviewSlots: async (classId: string) => {
    return apiRequest<ApiReviewSlots>(`/api/tas/classes/${classId}/review-slots`);
  },

  /**
   * Instructor: post 60-minute slots; times that already have one are skipped. Each start is an
   * ISO 8601 instant with an offset, on a whole minute, built in the school's time zone
   * (`institutions.timezone`), not the browser's.
   */
  createReviewSlots: async (classId: string, startsAt: string[]) => {
    return apiRequest<{ created: number }>(
      `/api/tas/classes/${classId}/review-slots`,
      { method: 'POST', body: JSON.stringify({ starts_at: startsAt }) },
    );
  },

  /** Instructor: delete a free slot (409 while a team holds it). */
  deleteReviewSlot: async (slotId: string) => {
    return apiRequest<void>(`/api/tas/review-slots/${slotId}`, { method: 'DELETE' });
  },

  /** Book a slot for a team, or move the team to it (409 when another team got it first). */
  bookReviewSlot: async (slotId: string, projectId: string) => {
    return apiRequest<ApiReviewSlotBooking>(
      `/api/tas/review-slots/${slotId}/book`,
      { method: 'POST', body: JSON.stringify({ project_id: projectId }) },
    );
  },

  /** Free the team's slot; `released` is false when it held none. */
  releaseReviewSlot: async (projectId: string) => {
    return apiRequest<{ released: boolean }>(
      `/api/tas/projects/${projectId}/review-slot/release`,
      { method: 'POST' },
    );
  },

  /** Claim a team's Review TA seat: TA self-appoints (omit userId); instructor appoints anyone. */
  setReviewTA: async (projectId: string, userId?: string) => {
    return apiRequest<{ message: string; project_id: string; user_id: string }>(
      `/api/tas/projects/${projectId}/review-tas`,
      { method: 'POST', body: JSON.stringify({ user_id: userId ?? null }) },
    );
  },

  /** Release a team's Review TA seat (the reviewer themselves, or the instructor). */
  releaseReviewTA: async (projectId: string, userId: string) => {
    return apiRequest<{ message: string; project_id: string; user_id: string }>(
      `/api/tas/projects/${projectId}/review-tas/${userId}`,
      { method: 'DELETE' },
    );
  },

  /** One team's full review workspace: members, all scores, notes (staff only). */
  getFinalReviewDetail: async (projectId: string) => {
    return apiRequest<ApiFinalReviewDetail>(`/api/tas/projects/${projectId}/final-review`);
  },

  /** Bulk-upsert one scorer role's rows (Home TA / Review TA / instructor). */
  saveFinalReviewScores: async (
    projectId: string,
    role: FinalReviewScoreRole,
    scores: FinalReviewScoreEntry[],
  ) => {
    return apiRequest<{ message: string; project_id: string; role: string; saved: number }>(
      `/api/tas/projects/${projectId}/final-review/scores`,
      { method: 'PUT', body: JSON.stringify({ role, scores }) },
    );
  },

  /** Replace the team's structured review-notes worksheet (Review TA / instructor). */
  saveFinalReviewNotes: async (
    projectId: string,
    content: Record<string, unknown>,
    templateVersion: number,
  ) => {
    return apiRequest<{ message: string; project_id: string; notes: ApiFinalReviewNotes }>(
      `/api/tas/projects/${projectId}/final-review/notes`,
      { method: 'PUT', body: JSON.stringify({ content, template_version: templateVersion }) },
    );
  },
};
