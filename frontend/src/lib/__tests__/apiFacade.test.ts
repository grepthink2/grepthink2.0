import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabaseClient', () => ({ supabase: { auth: {} } }));

import { ApiError, api, emptyMySubmissions } from '../api';
import { analyticsApi } from '../api/analytics';
import { assignmentsApi } from '../api/assignments';
import { authApi } from '../api/auth';
import { classesApi } from '../api/classes';
import { documentsApi } from '../api/documents';
import { emailApi } from '../api/email';
import { institutionsApi } from '../api/institutions';
import { interestApi } from '../api/interest';
import { mcpApi } from '../api/mcp';
import { messagesApi } from '../api/messages';
import { notificationsApi } from '../api/notifications';
import { officeHoursApi } from '../api/officeHours';
import { profilesApi } from '../api/profiles';
import { projectsApi } from '../api/projects';
import { scheduleApi } from '../api/schedule';
import { scrumApi } from '../api/scrum';
import { searchApi } from '../api/search';
import { staffingApi } from '../api/staffing';
import { tasApi } from '../api/tas';

/** The domain clients lib/api.ts spreads into `api`. */
const DOMAINS: Record<string, object> = {
  analyticsApi,
  assignmentsApi,
  authApi,
  classesApi,
  documentsApi,
  emailApi,
  institutionsApi,
  interestApi,
  mcpApi,
  messagesApi,
  notificationsApi,
  officeHoursApi,
  profilesApi,
  projectsApi,
  scheduleApi,
  scrumApi,
  searchApi,
  staffingApi,
  tasApi,
};

/** Every endpoint method the app calls through `api`, captured before lib/api.ts was split by domain. */
const METHODS = [
  'acceptProjectJoinRequest',
  'addManualRosterStudent',
  'addProjectMember',
  'addScrumRepo',
  'addTaskDependency',
  'aiDraftScrum',
  'answerMcpAuthorization',
  'assignAdmin',
  'assignProductOwner',
  'assignProjectTA',
  'assignScrumMaster',
  'bookReviewSlot',
  'bulkInviteStudents',
  'cancelInvite',
  'cancelJoinRequest',
  'cancelTeamInvite',
  'checkEmail',
  'checkTsrTexts',
  'checkUserExists',
  'confirmUnsubscribe',
  'createAssignment',
  'createClass',
  'createDocument',
  'createOfficeHours',
  'createProject',
  'createProjectMeeting',
  'createProjectTsr',
  'createReviewSlots',
  'createScrumComment',
  'createScrumTask',
  'createSprint',
  'createStory',
  'createUser',
  'deleteAssignment',
  'deleteConversation',
  'deleteDocument',
  'deleteManualRosterEntry',
  'deleteOfficeHours',
  'deleteProject',
  'deleteProjectMeeting',
  'deleteReviewSlot',
  'deleteScrumRepo',
  'deleteScrumStory',
  'deleteScrumTask',
  'demoteTA',
  'disconnectMcpConnection',
  'dismissJoinRequest',
  'finalizeDocument',
  'getAnalyticsDashboard',
  'getAnalyticsScope',
  'getAssignment',
  'getAssignmentTsrOverview',
  'getAssignments',
  'getClassDocuments',
  'getClassProjects',
  'getClassProjectsOverview',
  'getClassRoster',
  'getClassRosterTimeline',
  'getClassStudents',
  'getClassTAs',
  'getClassTaRoster',
  'getClassTurnInStats',
  'getClasses',
  'getClassesAttentionSummary',
  'getContacts',
  'getConversations',
  'getDocument',
  'getDocumentMarkdown',
  'getDocumentMarkdownFile',
  'getDocumentRevisions',
  'getDocumentStories',
  'getEmailPreferences',
  'getFeedbackOverview',
  'getFinalReviewDetail',
  'getFinalReviewSchedule',
  'getIncomingJoinRequests',
  'getInstitutions',
  'getMcpAuthorization',
  'getMcpConnections',
  'getMessages',
  'getMyAssignedTeams',
  'getMyAssignmentTsrs',
  'getMyEnrollmentRole',
  'getMyFeedback',
  'getMyInterestSubmission',
  'getMyInterests',
  'getMyJoinRequests',
  'getMySubmissions',
  'getMyTeamSchedule',
  'getNotifications',
  'getPendingTeamInvites',
  'getPersonProfile',
  'getProject',
  'getProjectDocuments',
  'getProjectJoinRequests',
  'getProjectMeetings',
  'getProjectMembers',
  'getProjectPendingInvites',
  'getProjectTAs',
  'getProjects',
  'getReviewSlots',
  'getSchedule',
  'getScrumBoard',
  'getScrumComments',
  'getScrumRepos',
  'getScrumSummary',
  'getSearchIndex',
  'getStaffingAssignments',
  'getStaffingProjectRank',
  'getStaffingStudents',
  'getTAMeetingSchedule',
  'getTAReviewTargets',
  'getTeamAttendance',
  'getTeamTsrs',
  'getUnsubscribeInfo',
  'inviteStudent',
  'joinClass',
  'leaveClass',
  'listOfficeHours',
  'loginCheck',
  'markAllNotificationsRead',
  'markAllPresent',
  'markConversationRead',
  'markNotificationRead',
  'markNotificationsRead',
  'moveScrumTask',
  'promoteToTA',
  'queueInvite',
  'refreshScrumPrStates',
  'rejectProjectJoinRequest',
  'releaseReviewSlot',
  'releaseReviewTA',
  'removeAdmin',
  'removeProductOwner',
  'removeProjectMember',
  'removeScrumMaster',
  'removeStudentFromClass',
  'removeTaskDependency',
  'requestJoinProject',
  'saveDocument',
  'saveFinalReviewNotes',
  'saveFinalReviewScores',
  'sendMessage',
  'setAssignmentLateWindow',
  'setClassTA',
  'setMeetingCadence',
  'setOfficeHoursCancellations',
  'setReviewTA',
  'setReviewWindow',
  'setReviewZoom',
  'setStoryOrder',
  'setTALateWindowPermission',
  'staffingAssign',
  'staffingAutoAssign',
  'staffingUnassign',
  'submitFeedback',
  'submitInterestForm',
  'updateAssignment',
  'updateAssignmentTsr',
  'updateClassEndDate',
  'updateClassExternalTasksUrl',
  'updateClassSprints',
  'updateClassStatus',
  'updateEmailPreferences',
  'updateOfficeHours',
  'updateProject',
  'updateProjectMeeting',
  'updateProjectMeetingSlot',
  'updateScrumSettings',
  'updateScrumTask',
  'updateSprint',
  'updateStory',
  'uploadClassRoster',
  'upsertAttendance',
  'verifyEduEmail',
];

describe('api facade', () => {
  it('exposes every endpoint method', () => {
    expect(Object.keys(api).sort()).toEqual(METHODS);
    for (const name of METHODS) {
      expect(typeof (api as Record<string, unknown>)[name]).toBe('function');
    }
  });

  it('takes each method from exactly one domain client', () => {
    const owners = new Map<string, string[]>();
    for (const [domain, client] of Object.entries(DOMAINS)) {
      for (const name of Object.keys(client)) owners.set(name, [...(owners.get(name) ?? []), domain]);
    }
    // Two clients with one name would leave `api` with whichever spreads last, and nothing would say so.
    const shared = [...owners].filter(([, domains]) => domains.length > 1).map(([name, domains]) => `${name}: ${domains.join(', ')}`);
    expect(shared).toEqual([]);
    // And these are all the clients api.ts spreads: together they make up `api`.
    expect([...owners.keys()].sort()).toEqual(Object.keys(api).sort());
  });

  it('re-exports the shared values and the error type', () => {
    expect(emptyMySubmissions()).toEqual({ tsrs: [], feedback_assignment_ids: [] });
    expect(new ApiError(404, 'Not found', 'Request failed')).toBeInstanceOf(Error);
  });
});
