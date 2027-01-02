import type { ApiRosterSection, ApiRosterUploadResult } from '@/lib/api';

const total = (sections: ApiRosterSection[] = []) => sections.reduce((sum, { students }) => sum + students, 0);

/**
 * What the API answers for a roster upload, or a dry run of one: nothing at all but what a test gives. Nobody is in two
 * sections unless the test says how many students there are.
 */
export const uploadAnswer = (rest: Partial<ApiRosterUploadResult> = {}): ApiRosterUploadResult => ({
  inserted_count: 0,
  matched_count: 0,
  removed_from_teams: 0,
  skipped_rows: [],
  sections: [],
  replaced: [],
  kept: [],
  student_count: total(rest.sections),
  replaced_count: total(rest.replaced),
  left_out: 0,
  leaving_teams: [],
  ...rest,
});
