/** Assignments, TSR review and feedback: endpoint methods spread into the `api` object in lib/api.ts. */
import { apiRequest } from './client';
import type {
  ApiAssignment,
  ApiAssignmentDetail,
  ApiAssignmentTsrEntry,
  ApiFeedbackOverview,
  ApiFeedbackSubmission,
  ApiMySubmissions,
  ApiTeamTsrs,
  ApiTsrOverview,
  ApiTsrTextCheck,
  CreateAssignmentPayload,
  SubmitFeedbackPayload,
  TsrQuestion,
  TsrTextPair,
  UpdateAssignmentPayload,
  UpdateAssignmentTsrPayload,
} from './types';

export const assignmentsApi = {

  /** Get all assignments for a class (GET /api/assignments?class_id=...) */
  getAssignments: async (classId: string) => {
    return apiRequest<{ assignments: ApiAssignment[] }>(`/api/assignments?class_id=${classId}`);
  },

  /**
   * One assignment by its id (GET /api/assignments/:id): what a link to `/app/assignments/:id` opens.
   * For a TSR it carries the caller's teams in its class. The class instructor gets any status; a
   * student or TA of the class a published one; anyone else, and a draft, the 404 of a missing one.
   */
  getAssignment: async (assignmentId: string) => {
    return apiRequest<ApiAssignmentDetail>(`/api/assignments/${assignmentId}`);
  },

  /** Student: own TSR, feedback and custom form submissions for every assignment in a class, in one request. */
  getMySubmissions: async (classId: string) => {
    return apiRequest<ApiMySubmissions>(`/api/assignments/my-submissions?class_id=${classId}`);
  },

  /** Create an assignment (instructor only — POST /api/assignments); answers the created assignment. */
  createAssignment: async (data: CreateAssignmentPayload) => {
    return apiRequest<ApiAssignment>('/api/assignments', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  /** Edit an assignment (instructor only — PATCH /api/assignments/:id); answers the updated assignment. */
  updateAssignment: async (assignmentId: string, data: UpdateAssignmentPayload) => {
    return apiRequest<ApiAssignment>(`/api/assignments/${assignmentId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  /**
   * Set or move (an ISO time with an offset) or remove (null) an assignment's late window
   * (PUT /api/assignments/:id/late-window): the class instructor, or a TA with the class's
   * late-window permission on a TSR assignment. Answers the updated assignment.
   */
  setAssignmentLateWindow: async (assignmentId: string, acceptUntil: string | null): Promise<ApiAssignment> => {
    return apiRequest<ApiAssignment>(`/api/assignments/${assignmentId}/late-window`, {
      method: 'PUT',
      body: JSON.stringify({ accept_until: acceptUntil }),
    });
  },

  /** Delete an assignment, and a custom one's form and answers (instructor only — DELETE /api/assignments/:id, 204) */
  deleteAssignment: async (assignmentId: string) => {
    return apiRequest<void>(`/api/assignments/${assignmentId}`, { method: 'DELETE' });
  },

  /** Student's TSR submissions for an assignment (GET /api/assignments/:id/tsrs) */
  getMyAssignmentTsrs: async (assignmentId: string) => {
    return apiRequest<{ tsrs: ApiAssignmentTsrEntry[] }>(`/api/assignments/${assignmentId}/tsrs`);
  },

  /**
   * One TSR's responses, every team the caller may read (GET /api/assignments/:id/tsr-overview):
   * all of them for the class instructor, a TA's own teams for a TA.
   */
  getAssignmentTsrOverview: async (assignmentId: string) => {
    return apiRequest<ApiTsrOverview>(`/api/assignments/${assignmentId}/tsr-overview`);
  },

  /**
   * One team's TSRs, newest due date first (GET /api/projects/:id/tsrs): the class instructor, or
   * the team's meeting TA. The TSRs that have opened, and any other the team has answers for.
   */
  getTeamTsrs: async (projectId: string) => {
    return apiRequest<ApiTeamTsrs>(`/api/projects/${projectId}/tsrs`);
  },

  /**
   * How likely each pair of answers to a question comes from one text
   * (POST /api/assignments/:id/tsr-text-checks), 1 to 40 pairs of TSR ids, each of one team and
   * about one person. For whoever may read the answers. A pair without an answer is left out, and
   * `checks` is empty while the check is switched off (`text_checks: false` in the two reads above).
   */
  checkTsrTexts: async (assignmentId: string, question: TsrQuestion, pairs: TsrTextPair[]) => {
    return apiRequest<{ checks: ApiTsrTextCheck[] }>(`/api/assignments/${assignmentId}/tsr-text-checks`, {
      method: 'POST',
      body: JSON.stringify({ question, pairs }),
    });
  },

  /** Update one TSR row linked to an assignment (PATCH /api/assignments/:id/tsrs/:tsrId) */
  updateAssignmentTsr: async (
    assignmentId: string,
    tsrId: string,
    data: UpdateAssignmentTsrPayload,
  ): Promise<ApiAssignmentTsrEntry> => {
    return apiRequest<ApiAssignmentTsrEntry>(`/api/assignments/${assignmentId}/tsrs/${tsrId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  /** Submit (or update) a student's feedback response (POST /api/assignments/:id/feedback) */
  submitFeedback: async (assignmentId: string, data: SubmitFeedbackPayload) => {
    return apiRequest<{ message: string; submission: ApiFeedbackSubmission }>(
      `/api/assignments/${assignmentId}/feedback`,
      { method: 'POST', body: JSON.stringify(data) },
    );
  },

  /** Student's own feedback submission (GET /api/assignments/:id/feedback/me) */
  getMyFeedback: async (assignmentId: string) => {
    return apiRequest<{ submission: ApiFeedbackSubmission | null }>(
      `/api/assignments/${assignmentId}/feedback/me`,
    );
  },

  /** Instructor overview of all feedback responses (GET /api/assignments/:id/feedback/overview) */
  getFeedbackOverview: async (assignmentId: string) => {
    return apiRequest<ApiFeedbackOverview>(
      `/api/assignments/${assignmentId}/feedback/overview`,
    );
  },
};
