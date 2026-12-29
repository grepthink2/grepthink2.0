import { Alert } from '@components/Alert/Alert';
import { Button } from '@components/Button/Button';
import { touches } from '../../model/changes';
import type { Change } from '../../model/types';
import { plural } from '../../model/words';
import type { Unit } from './Marks';

/** What an edit does to answers already given, on the block it was made to. */
export function Impact({ change, unit, onUndo }: { change: Change; unit: Unit; onUndo: () => void }) {
  if (!touches(change)) return null;
  return (
    <Alert
      tone="warning"
      title={`${plural(change.teams, unit)} answered ${change.line}`}
      actions={<Button size="sm" variant="outline" onClick={onUndo}>Put it back as it was</Button>}
    >
      Their answers stay exactly as given, and are read as from an earlier version.
    </Alert>
  );
}
