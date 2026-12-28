/** What an evidence card says, from the fields the API answers. */
import { format } from 'date-fns';
import { SOURCE_LABEL } from '../../model/labels';
import type { EvidenceData, EvidenceSource } from '../../model/types';
import { plural } from '../../model/words';

const NOTHING_YET: Record<EvidenceSource, string> = {
  sprint_report: 'No sprint report yet',
  release_summary: 'No release summary yet',
  test_report: 'No test plan yet',
  burnup: 'No sprint has started',
  attendance: 'No meetings recorded',
  repositories: 'No repository linked',
};

/** "Mar 9": an instant in the viewer's zone, a calendar day (a sprint's) as itself. */
function shortDate(iso: string | null): string {
  if (!iso) return '';
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  const when = day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])) : new Date(iso);
  return Number.isNaN(when.getTime()) ? '' : format(when, 'MMM d');
}

const dotted = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(' · ');
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "Tidepool’s test plan and report". */
export function evidenceName(source: EvidenceSource, teamName: string): string {
  const label = SOURCE_LABEL[source];
  return `${teamName}’s ${label.startsWith('TA ') ? label : label.charAt(0).toLowerCase() + label.slice(1)}`;
}

/** The card's line for data that has arrived. */
export function evidenceLine(source: EvidenceSource, data: EvidenceData): string {
  if (data.state === 'none') return NOTHING_YET[source];
  if (data.state === 'withheld') return 'Only the instructor and the Meeting TA see attendance';
  if ('repos' in data) return plural(data.repos.length, 'repository', 'repositories');
  if ('by_member' in data) return plural(data.meetings, 'meeting');
  if ('days' in data) {
    const { sprint } = data;
    const dates = sprint ? [shortDate(sprint.starts_at), shortDate(sprint.ends_at)].filter(Boolean).join(' – ') : '';
    return dotted(sprint?.name, dates, `${data.done} of ${data.total} ${data.unit} done`);
  }
  const final = data.state === 'final';
  const when = shortDate(final ? data.finalized_at : data.updated_at);
  const did = when ? `${final ? 'finalized' : 'last edited'} ${when}` : '';
  if ('sprint_name' in data) return dotted(data.sprint_name, data.sprint_name ? did : capital(did));
  if (!final) return dotted('Draft', did);
  const tests = 'tests_total' in data && data.tests_total !== null && data.tests_passed !== null
    ? `${data.tests_passed} of ${plural(data.tests_total, 'test')} passed`
    : '';
  return dotted(capital(did || 'finalized'), tests);
}
