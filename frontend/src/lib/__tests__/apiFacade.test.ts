import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabaseClient', () => ({ supabase: { auth: {} } }));

import { ApiError, api, emptyMySubmissions } from '../api';
import { analyticsApi } from '../api/analytics';
import { assignmentsApi } from '../api/assignments';
import { authApi } from '../api/auth';
import { classesApi } from '../api/classes';
import { documentsApi } from '../api/documents';
import { formsApi } from '../api/forms';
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
  formsApi,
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

describe('api facade', () => {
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
    expect(emptyMySubmissions()).toEqual({ tsrs: [], feedback_assignment_ids: [], custom: [] });
    expect(new ApiError(404, 'Not found', 'Request failed')).toBeInstanceOf(Error);
  });
});
