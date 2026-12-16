/** Profiles: endpoint methods spread into the `api` object in lib/api.ts. */
import { apiRequest } from './client';
import type { ApiPersonProfile, ApiProfile } from './types';

export const profilesApi = {
  /**
   * Check the code sent to a new school (roster) email and, when it matches, save the address.
   * Answers the caller's profile. A refusal (a wrong or expired code, too many tries, an address
   * another account holds) carries a `detail` written for the reader.
   */
  verifyEduEmail: async (eduEmail: string, code: string) =>
    apiRequest<ApiProfile>('/api/profiles/verify-edu-email', {
      method: 'POST',
      body: JSON.stringify({ edu_email: eduEmail, code }),
    }),

  /**
   * One person as the caller may see them: someone they share a class with, or themself. A 404
   * answers an id that names nobody, a malformed id and someone the caller shares no class with:
   * the same answer for all three.
   */
  getPersonProfile: async (userId: string, signal?: AbortSignal) =>
    apiRequest<ApiPersonProfile>(`/api/profiles/${encodeURIComponent(userId)}`, { signal }),
};
