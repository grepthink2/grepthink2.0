import type { ApiRosterStudent } from '@/lib/api';
import type { Class } from '@/lib/classContext';
import { csvCell } from '@/lib/csv';

export interface ClassExportRow {
  first_name: string;
  last_name: string;
  roster_email: string;
  email: string;
  project: string;
  /** The sections they are in: "01, 02". */
  section: string;
}

const CSV_HEADERS = ['First Name', 'Last Name', 'Roster Email', 'Email', 'Project'] as const;

export function rosterStudentToExportRow(student: ApiRosterStudent): ClassExportRow {
  const project =
    student.project?.trim() ||
    (student.projects?.length ? student.projects.join(', ') : '');

  return {
    first_name: student.first_name?.trim() ?? '',
    last_name: student.last_name?.trim() ?? '',
    roster_email: student.roster_email?.trim() ?? '',
    email: student.grepthink_email?.trim() ?? '',
    project,
    section: (student.sections ?? []).map((section) => section.name).join(', '),
  };
}

/** `withSections` adds a Section column. It is the last, so that a sheet made for the other columns still reads them. */
export function buildClassExportCsv(rows: ClassExportRow[], withSections = false): string {
  const lines = [
    [...CSV_HEADERS, ...(withSections ? ['Section'] : [])].join(','),
    ...rows.map((row) =>
      [row.first_name, row.last_name, row.roster_email, row.email, row.project, ...(withSections ? [row.section] : [])]
        .map(csvCell)
        .join(','),
    ),
  ];
  return lines.join('\r\n');
}

export function buildExportFilename(classItem: Class): string {
  const term = (classItem.term ?? '').trim();
  let year = classItem.year;
  if (year == null && classItem.start_date) {
    year = Number(classItem.start_date.slice(0, 4));
  }
  const name = classItem.name.trim();
  const base = [term, year != null ? String(year) : '', name].filter(Boolean).join(' ');
  return base.replace(/[/\\:*?"<>|]/g, '-');
}
