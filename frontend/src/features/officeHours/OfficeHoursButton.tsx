import { useState } from 'react';
import { Button } from '@/components/Button/Button';
import { useSelectedClassRole } from '@/lib/classContext';
import { lazyModal } from '@/lib/lazyModal';
import type { OfficeHoursModalProps } from './OfficeHoursModal';

// The dialog and its form load the first time it opens: Home carries only this button.
const OfficeHoursModal = lazyModal(() => import('./OfficeHoursModal'), (p: OfficeHoursModalProps) => p.open);

export interface OfficeHoursButtonProps {
  /** The selected class. */
  classId: string | null | undefined;
  /** The class's school's zone, from `useSchoolTimezone(class.institution.id)`. */
  schoolZone: string;
}

/**
 * "Office hours" in the Home schedule card's header: the instructor and the TAs of the selected class
 * post and manage theirs in a dialog. Nothing for a student, and nothing in "View class as student"
 * (the role in view is then a student's).
 */
export function OfficeHoursButton({ classId, schoolZone }: OfficeHoursButtonProps) {
  const role = useSelectedClassRole();
  const [open, setOpen] = useState(false);
  if (!classId || (role !== 'instructor' && role !== 'ta')) return null;
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        Office hours
      </Button>
      <OfficeHoursModal
        key={classId}
        open={open}
        onClose={() => setOpen(false)}
        classId={classId}
        schoolZone={schoolZone}
        role={role}
      />
    </>
  );
}
