import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { GripVertical } from 'lucide-react';
import { settled } from '@/components/hooks/motion';
import { usePresence } from '@/components/hooks/usePresence';
import type { Student } from './assignTypes';
import type { Box } from './useReturningStudents';
import './StudentDropSlot.scss';
import './ReturningStudent.scss';

interface ReturningStudentProps {
  student: Student;
  /** Where the card rests: over the student's row, or over the seat they left when no row is on screen. */
  box: Box;
  /** Whether that is their row. If not, the card only fades. */
  home: boolean;
  /** The page's order of seats: a new one starts the glides under way again. */
  order: string;
  onGone: () => void;
}

/**
 * A student on the way from a seat back to their row. The row is in a box that scrolls, which would cut
 * it off for most of the way, so this card makes the trip over the page and fades once it is there. The
 * row under it says everything already, so it is hidden from assistive technology.
 */
export default function ReturningStudent({ student, box, home, order, onGone }: ReturningStudentProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(true);
  const { mounted, leaving } = usePresence(open, ref);

  // After every layout effect, useReorder's too, so the glide it waits for has begun.
  useEffect(() => {
    let current = true;
    void (home && ref.current ? settled(ref.current) : Promise.resolve()).then(() => {
      if (current) setOpen(false);
    });
    return () => {
      current = false;
    };
  }, [home, order]);

  const gone = useEffectEvent(onGone);
  useLayoutEffect(() => {
    if (!mounted) gone();
  }, [mounted]);

  if (!mounted) return null;
  return (
    <div
      ref={ref}
      className={`drop-slot__assigned returning-student${leaving ? ' returning-student--leaving' : ''}`}
      style={box}
      data-reorder-id={home ? student.id : undefined}
      aria-hidden="true"
    >
      <GripVertical size={16} className="drop-slot__grip" />
      <div className="drop-slot__identity">
        <span className="drop-slot__name">{student.name}</span>
        <span className="drop-slot__email">{student.email}</span>
      </div>
    </div>
  );
}
