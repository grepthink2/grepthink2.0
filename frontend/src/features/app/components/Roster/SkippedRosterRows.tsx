import { Alert } from '@/components/Alert/Alert';
import type { ApiSkippedRosterRow } from '@/lib/api';

/** Rows listed before the rest become "and n more". */
const MAX_LISTED = 10;

interface SkippedRosterRowsProps {
  /** The upload's `skipped_rows`. Always render it: it folds in when there are some, and out when there are none. */
  rows: ApiSkippedRosterRow[];
  onDismiss?: () => void;
  className?: string;
}

/** Which rows of an uploaded roster were left out for having no email, and what to do about them. */
export default function SkippedRosterRows({ rows, onDismiss, className }: SkippedRosterRowsProps) {
  const listed = rows.slice(0, MAX_LISTED).map(({ row, name }) => (name ? `${name} (row ${row})` : `Row ${row}`));
  const more = rows.length - listed.length;
  return (
    <Alert
      open={rows.length > 0}
      tone="warning"
      title={`${rows.length} ${rows.length === 1 ? 'row was' : 'rows were'} skipped: no email`}
      onDismiss={onDismiss}
      className={className}
    >
      <p>
        {listed.join(', ')}
        {more > 0 && `, and ${more} more`}
      </p>
      <p>Add their emails to the CSV and upload it again, or use Add Student on the Roster page.</p>
    </Alert>
  );
}
