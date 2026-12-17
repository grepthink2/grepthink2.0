import React, { useEffect, useState } from 'react';
import { api, type ApiRosterTimelineStudent } from '@/lib/api';
import { Button } from '@/components/Button/Button';
import { Modal } from '@/components/Modal/Modal';
import { Skeleton } from '@/components/Skeleton/Skeleton';
import { formatPacificTimestamp } from '@features/app/utils/reviewDates';
import './RosterTimelineModal.scss';

interface RosterTimelineModalProps {
  isOpen: boolean;
  onClose: () => void;
  classId: string;
}

/**
 * When each student joined the course, joined a team, or was marked dropped. The kit's Modal moves
 * focus in, keeps Tab inside, closes on Esc and the scrim, and gives focus back to the button that
 * opened it. Closing mid-load is allowed: the fetch's `cancelled` flag drops a late answer.
 */
const RosterTimelineModal: React.FC<RosterTimelineModalProps> = ({
  isOpen,
  onClose,
  classId,
}) => {
  const [rows, setRows] = useState<ApiRosterTimelineStudent[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The modal stays mounted while closed: each opening (or a new class while open) starts from a
  // clean loading state, set during render so the first frame never shows the last class's rows.
  const loadKey = isOpen && classId ? classId : null;
  const [shownKey, setShownKey] = useState<string | null>(null);
  if (loadKey !== shownKey) {
    setShownKey(loadKey);
    if (loadKey) {
      setLoading(true);
      setError(null);
      setRows([]);
    }
  }

  useEffect(() => {
    if (!isOpen || !classId) return;

    let cancelled = false;
    api.getClassRosterTimeline(classId)
      .then(({ students }) => {
        if (!cancelled) setRows(students);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load timeline');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, classId]);

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      size="lg"
      width={960}
      className="roster-timeline-modal"
      title="Enrollment Timeline"
      subtitle="When each student joined the course, joined a team, or was marked dropped on the roster."
      footer={<Button variant="outline" onClick={onClose}>Close</Button>}
    >
      {loading && (
        <div className="roster-timeline-modal__skeleton" aria-busy="true">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} height={40} radius={8} />
          ))}
        </div>
      )}

      {!loading && error && (
        <p className="roster-timeline-modal__error" role="alert">{error}</p>
      )}

      {!loading && !error && rows.length === 0 && (
        <p className="roster-timeline-modal__empty">No students on the roster yet.</p>
      )}

      {!loading && !error && rows.length > 0 && (
        <div className="roster-timeline-modal__table-wrap">
          <table className="roster-timeline-modal__table">
            <thead>
              <tr>
                <th scope="col">Student</th>
                <th scope="col">Joined course</th>
                <th scope="col">Joined team</th>
                <th scope="col">Dropped</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <span className="roster-timeline-modal__name">{row.name}</span>
                    <span className="roster-timeline-modal__email">{row.email}</span>
                  </td>
                  <td>{formatPacificTimestamp(row.enrolled_at)}</td>
                  <td>
                    {row.team_joined_at ? (
                      <>
                        {formatPacificTimestamp(row.team_joined_at)}
                        {row.project_name && (
                          <span className="roster-timeline-modal__project">
                            {row.project_name}
                          </span>
                        )}
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>{formatPacificTimestamp(row.dropped_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
};

export default RosterTimelineModal;
