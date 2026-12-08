/** Projects, membership, join requests and project TSRs: endpoint methods spread into the `api` object in lib/api.ts. */
import { apiRequest } from './client';
import { supabase } from '../supabaseClient';
import type {
  ApiIncomingJoinRequest,
  ApiJoinRequestRow,
  ApiProject,
  ApiProjectJoinRequest,
  ApiProjectMeeting,
  ApiProjectMember,
  ApiProjectMembership,
  ApiProjectPendingInvite,
  ApiTSR,
  CreateProjectPayload,
  CreateTsrPayload,
  ProjectMeetingPayload,
} from './types';

export const projectsApi = {

  getProject: async (projectId: string) => {
    return apiRequest<{ project: ApiProject }>(`/api/projects/${projectId}`);
  },

  getProjects: async (classId?: string) => {
    const searchParams = new URLSearchParams();
    if (classId) {
      searchParams.set('class_id', classId);
    }
    const query = searchParams.toString();
    return apiRequest<{ projects: ApiProject[] }>(`/api/projects${query ? `?${query}` : ''}`);
  },

  /** Ask to join a project; answers the request as saved. */
  requestJoinProject: async (projectId: string, message?: string): Promise<ApiJoinRequestRow> => {
    const trimmed = message?.trim();
    const res = await apiRequest<ApiJoinRequestRow | { message: string; request: ApiJoinRequestRow }>(
      '/api/projects/request-join',
      {
        method: 'POST',
        body: JSON.stringify({ project_id: projectId, message: trimmed ? trimmed : null }),
      },
    );
    // An older backend answers {message, request, project}.
    return 'request' in res ? res.request : res;
  },

  getProjectJoinRequests: async (projectId: string) => {
    return apiRequest<{ requests: ApiProjectJoinRequest[] }>(`/api/projects/${projectId}/join-requests`);
  },

  /** Pending join requests on every team the caller reviews in a class, in one request. */
  getIncomingJoinRequests: async (classId: string) => {
    return apiRequest<{ requests: ApiIncomingJoinRequest[] }>(
      `/api/projects/incoming-join-requests?class_id=${encodeURIComponent(classId)}`,
    );
  },

  getPendingTeamInvites: async (classId: string) => {
    return apiRequest<{ requests: ApiProjectJoinRequest[] }>(
      `/api/projects/pending-invites?class_id=${encodeURIComponent(classId)}`,
    );
  },

  getMyJoinRequests: async (classId: string) => {
    return apiRequest<{ requests: ApiProjectJoinRequest[] }>(
      `/api/projects/my-join-requests?class_id=${encodeURIComponent(classId)}`,
    );
  },

  getProjectMembers: async (projectId: string) => {
    return apiRequest<{ members: ApiProjectMember[] }>(`/api/projects/${projectId}/members`);
  },

  createProjectTsr: async (projectId: string, data: CreateTsrPayload) => {
    return apiRequest<{ tsr: ApiTSR }>(`/api/tsrs`, {
      method: 'POST',
      body: JSON.stringify({
        ...data,
        project_id: projectId,
        week: data.week ?? 1,
      }),
    });
  },

  getProjectTsrs: async (projectId: string) => {
    return apiRequest<{ tsrs: ApiTSR[] }>(`/api/tsrs/${projectId}`);
  },

  /** Accept a join request or a team invitation; answers the new membership as saved. */
  acceptProjectJoinRequest: async (requestId: string): Promise<ApiProjectMembership | null> => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      throw new Error('No authenticated user available');
    }
    const res = await apiRequest<ApiProjectMembership | { message: string; user_id: string }>(
      '/api/projects/accept-request',
      {
        method: 'POST',
        body: JSON.stringify({ request_id: requestId, user_id: user.id }),
      },
    );
    // An older backend answers {message, user_id}, which names no team or role.
    return 'project_id' in res ? res : null;
  },

  rejectProjectJoinRequest: async (requestId: string) => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      throw new Error('No authenticated user available');
    }
    return apiRequest<{ message: string; user_id: string }>('/api/projects/reject-request', {
      method: 'POST',
      body: JSON.stringify({ request_id: requestId, user_id: user.id }),
    });
  },

  dismissJoinRequest: async (requestId: string) => {
    return apiRequest<{ message: string; request_id: string }>('/api/projects/dismiss-request', {
      method: 'POST',
      body: JSON.stringify({ request_id: requestId }),
    });
  },

  cancelJoinRequest: async (requestId: string) => {
    return apiRequest<{ message: string; request_id: string }>('/api/projects/cancel-request', {
      method: 'POST',
      body: JSON.stringify({ request_id: requestId }),
    });
  },

  cancelTeamInvite: async (requestId: string) => {
    return apiRequest<{ message: string; request_id: string }>('/api/projects/cancel-invite', {
      method: 'POST',
      body: JSON.stringify({ request_id: requestId }),
    });
  },

  getProjectPendingInvites: async (projectId: string) => {
    return apiRequest<{ invites: ApiProjectPendingInvite[] }>(`/api/projects/${projectId}/pending-invites`);
  },

  /** Create a project (full form: POST /api/projects); answers the project created. */
  createProject: async (data: CreateProjectPayload): Promise<ApiProject> => {
    const res = await apiRequest<ApiProject | { message: string; project: ApiProject }>('/api/projects', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    // An older backend answers {message, project}.
    return 'project' in res ? res.project : res;
  },

  /**
   * Add someone to a project, or invite them. The class instructor's add answers the membership as
   * saved; an owner's, Product Owner's or admin's answers the invitation, which has `invited_by`.
   */
  addProjectMember: async (
    projectId: string,
    data: { user_id: string; role?: string },
  ): Promise<ApiProjectMembership | ApiJoinRequestRow> => {
    const res = await apiRequest<
      | ApiProjectMembership
      | ApiJoinRequestRow
      | { message: string; request?: ApiJoinRequestRow | null; role?: string }
    >(`/api/projects/${projectId}/members`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
    if ('project_id' in res) return res;
    // An older backend answers {message, request} for an invitation and {message, user_id, role} otherwise.
    return res.request ?? { project_id: projectId, user_id: data.user_id, role: res.role ?? data.role ?? 'member' };
  },

  /** Remove a member from a project (instructor or authorized role). */
  removeProjectMember: async (projectId: string, userId: string) => {
    return apiRequest<{ message: string }>(`/api/projects/${projectId}/members/${userId}`, {
      method: 'DELETE',
    });
  },

  /** Update a project's name, description, and/or team size (PATCH /api/projects/:id). */
  updateProject: async (projectId: string, data: {
    name?: string;
    description?: string;
    team_size?: number;
    image_url?: string | null;
  }) => {
    return apiRequest<{ message: string; project: ApiProject }>(`/api/projects/${projectId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  /** Delete a project (DELETE /api/projects/:id). */
  deleteProject: async (projectId: string) => {
    return apiRequest<{ message: string }>(`/api/projects/${projectId}`, {
      method: 'DELETE',
    });
  },

  /** Assign the 'product owner' Scrum role to a member (POST /api/projects/:id/assign-product-owner). */
  assignProductOwner: async (projectId: string, userId: string) => {
    return apiRequest<{ message: string }>(`/api/projects/${projectId}/assign-product-owner`, {
      method: 'POST',
      body: JSON.stringify({ user_id: userId }),
    });
  },

  /** Assign the 'scrum master' role to a member (POST /api/projects/:id/assign-scrum-master). */
  assignScrumMaster: async (projectId: string, userId: string) => {
    return apiRequest<{ message: string }>(`/api/projects/${projectId}/assign-scrum-master`, {
      method: 'POST',
      body: JSON.stringify({ user_id: userId }),
    });
  },

  /** Assign the 'admin' role to a member (instructor or class TA only). */
  assignAdmin: async (projectId: string, userId: string) => {
    return apiRequest<{ message: string }>(`/api/projects/${projectId}/assign-admin`, {
      method: 'POST',
      body: JSON.stringify({ user_id: userId }),
    });
  },

  /** Demote the product owner back to member (POST /api/projects/:id/remove-product-owner). */
  removeProductOwner: async (projectId: string, userId: string) => {
    return apiRequest<{ message: string }>(`/api/projects/${projectId}/remove-product-owner`, {
      method: 'POST',
      body: JSON.stringify({ user_id: userId }),
    });
  },

  /** Demote the scrum master back to member (POST /api/projects/:id/remove-scrum-master). */
  removeScrumMaster: async (projectId: string, userId: string) => {
    return apiRequest<{ message: string }>(`/api/projects/${projectId}/remove-scrum-master`, {
      method: 'POST',
      body: JSON.stringify({ user_id: userId }),
    });
  },

  /** Demote an admin back to member (POST /api/projects/:id/remove-admin). */
  removeAdmin: async (projectId: string, userId: string) => {
    return apiRequest<{ message: string }>(`/api/projects/${projectId}/remove-admin`, {
      method: 'POST',
      body: JSON.stringify({ user_id: userId }),
    });
  },

  /** A team's own meetings, and whether the caller may change them (GET /api/projects/:id/meetings). */
  getProjectMeetings: async (projectId: string) => {
    return apiRequest<{ meetings: ApiProjectMeeting[]; can_manage: boolean }>(`/api/projects/${projectId}/meetings`);
  },

  /** Add a team meeting, Product Owner only (POST /api/projects/:id/meetings). */
  createProjectMeeting: async (projectId: string, payload: ProjectMeetingPayload) => {
    return apiRequest<ApiProjectMeeting>(`/api/projects/${projectId}/meetings`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  /** Change a team meeting, Product Owner only (PATCH /api/projects/:id/meetings/:meetingId). */
  updateProjectMeeting: async (projectId: string, meetingId: string, payload: Partial<ProjectMeetingPayload>) => {
    return apiRequest<ApiProjectMeeting>(`/api/projects/${projectId}/meetings/${meetingId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  /** Delete a team meeting, Product Owner only (DELETE /api/projects/:id/meetings/:meetingId). */
  deleteProjectMeeting: async (projectId: string, meetingId: string): Promise<void> => {
    await apiRequest<void>(`/api/projects/${projectId}/meetings/${meetingId}`, { method: 'DELETE' });
  },
};
