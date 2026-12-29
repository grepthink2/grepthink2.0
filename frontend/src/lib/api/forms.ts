/** Forms: endpoint methods spread into the `api` object in lib/api.ts. */
import { apiRequest } from './client';
import type {
  ApiAssignmentForm,
  ApiEvidenceMap,
  ApiForm,
  ApiFormAnswer,
  ApiFormPlace,
  ApiFormSource,
  ApiFormStart,
  ApiFormSubmissions,
  ApiFormSummary,
  ApiFormUse,
  ApiProjectTemplate,
  ApiReviewForm,
  ApiReviewGuide,
  CreateFormInput,
  SaveFormDraftInput,
  SaveReviewAnswersInput,
  SubmitAssignmentFormInput,
} from './types';

export const formsApi = {
  // authoring

  /** The class's review form, its description template and its custom assignments' forms (the class instructor). */
  getClassForms: async (classId: string) => {
    return apiRequest<{ forms: ApiFormSummary[] }>(`/api/classes/${classId}/forms`);
  },

  /** What a new form can start from: GrepThink's templates, the caller's own forms, then blank. */
  getFormStarts: async (classId: string, use: ApiFormUse) => {
    return apiRequest<{ starts: ApiFormStart[] }>(`/api/classes/${classId}/form-starts?use=${use}`);
  },

  /** Start a form from a copy of its start. 409 when the class has a form of that use, or the assignment a form. */
  createForm: async (classId: string, body: CreateFormInput) => {
    return apiRequest<ApiForm>(`/api/classes/${classId}/forms`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  getForm: async (formId: string) => {
    return apiRequest<ApiForm>(`/api/forms/${formId}`);
  },

  /** Save the whole draft. 409 `FORM_DRAFT_STALE` when it was written since `rev`: nothing is saved. */
  saveFormDraft: async (formId: string, body: SaveFormDraftInput) => {
    return apiRequest<{ rev: number; saved_at: string }>(`/api/forms/${formId}/draft`, {
      method: 'PUT',
      body: JSON.stringify(body),
    });
  },

  /** "Show to students": acts at once, on a published form too. */
  patchForm: async (formId: string, body: { team_page_on: boolean }) => {
    return apiRequest<ApiForm>(`/api/forms/${formId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },

  /** Make the draft what people use. 422 with `detail: ApiFormPublishError[]`; 409 `FORM_DRAFT_STALE`. */
  publishForm: async (formId: string, rev: number) => {
    return apiRequest<ApiForm>(`/api/forms/${formId}/publish`, {
      method: 'POST',
      body: JSON.stringify({ rev }),
    });
  },

  /**
   * Back to the published blocks. 409 when the form was never published. Pass the `rev` on screen, so that
   * changes another tab saved since are refused (409 `FORM_DRAFT_STALE`) and not thrown away unseen.
   */
  discardFormChanges: async (formId: string, rev?: number) => {
    return apiRequest<ApiForm>(`/api/forms/${formId}/discard`, {
      method: 'POST',
      body: JSON.stringify({ rev }),
    });
  },

  /** Delete a form that was never published (204); 409 once it was. */
  deleteForm: async (formId: string) => {
    return apiRequest<void>(`/api/forms/${formId}`, { method: 'DELETE' });
  },

  // the review form in use

  /** A team's published review form with every role's answers (the instructor and the class's TAs). */
  getReviewForm: async (projectId: string) => {
    return apiRequest<ApiReviewForm>(`/api/projects/${projectId}/review-form`);
  },

  /**
   * Save the answers sent, and no other; one that is refused refuses them all. Answers the team's current
   * ones. 409 `FORM_VERSION_CHANGED` when the form was published again since: nothing is saved.
   */
  saveReviewAnswers: async (projectId: string, body: SaveReviewAnswersInput) => {
    return apiRequest<{ answers: ApiFormAnswer[] }>(`/api/projects/${projectId}/review-form/answers`, {
      method: 'PUT',
      body: JSON.stringify(body),
    });
  },

  /** What GrepThink holds about a team, for its reviewers: the sources asked for, or all six. */
  getEvidence: async (projectId: string, sources?: ApiFormSource[]) => {
    const query = sources ? `?sources=${sources.join(',')}` : '';
    return apiRequest<{ evidence: ApiEvidenceMap }>(`/api/projects/${projectId}/evidence${query}`);
  },

  /** What students read before their review; null while there is nothing to show. */
  getReviewGuide: async (classId: string) => {
    return apiRequest<{ guide: ApiReviewGuide | null }>(`/api/classes/${classId}/review-guide`);
  },

  // the description template in use

  /** What Create Project asks in this class: its published description template, or GrepThink's own. */
  getProjectTemplate: async (classId: string) => {
    return apiRequest<{ template: ApiProjectTemplate }>(`/api/classes/${classId}/project-template`);
  },

  // custom assignments

  /** A published custom assignment's form, its window, and the caller's places with what they submitted. */
  getAssignmentForm: async (assignmentId: string) => {
    return apiRequest<ApiAssignmentForm>(`/api/assignments/${assignmentId}/form`);
  },

  /**
   * Submit one place, or submit it again (a student of the class, while the window is open): the body is every
   * answer, and what it leaves out is cleared. 422 with `detail: ApiFormMissingAnswer[]`; 409
   * `FORM_VERSION_CHANGED` when the form was published since it was read: nothing is saved.
   */
  submitAssignmentForm: async (assignmentId: string, body: SubmitAssignmentFormInput) => {
    return apiRequest<ApiFormPlace>(`/api/assignments/${assignmentId}/form/submission`, {
      method: 'PUT',
      body: JSON.stringify(body),
    });
  },

  /** Who submitted what, and who has not (the class instructor). */
  getFormSubmissions: async (assignmentId: string) => {
    return apiRequest<ApiFormSubmissions>(`/api/assignments/${assignmentId}/form/submissions`);
  },
};
