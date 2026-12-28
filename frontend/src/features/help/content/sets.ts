import type { GuideSet, HelpRole } from '../guideTypes';

/**
 * Every guide planned for each role, by id and in order. An id with no guide yet is not listed on the page, so writing a
 * guide adds its file and leaves this one alone. A guide belongs to one wording: a task that more than one role does has
 * an id for each of them.
 */
export const sets: Record<HelpRole, GuideSet> = {
  student: {
    start_here: ['join-class', 'find-team', 'submit-tsr'],
    more: [
      'ta-meeting', 'scrum-board', 'team-document', 'start-project', 'messages-student', 'calendar-student', 'discord',
    ],
  },
  ta: {
    start_here: ['set-meeting', 'take-attendance', 'review-tsrs'],
    more: [
      'final-review-signup', 'score-final-review', 'office-hours-ta', 'late-submissions-ta', 'messages-ta', 'calendar-ta',
    ],
  },
  instructor: {
    start_here: ['create-class', 'bring-roster', 'create-tsr'],
    more: [
      'assign-students', 'add-tas', 'late-submissions-instructor', 'run-final-reviews', 'read-dashboard',
      'office-hours-instructor', 'messages-instructor',
    ],
  },
};
