import React, { useEffect, useEffectEvent, useRef, useState } from 'react';
import { api, type ApiClassTa } from '@/lib/api';
import { getInitials } from '@features/app/utils/memberUtils';
import { Alert } from '@/components/Alert/Alert';
import { Button } from '@/components/Button/Button';
import { Modal } from '@/components/Modal/Modal';
import { Skeleton } from '@/components/Skeleton/Skeleton';
import { DrawnCheck, SwapLabel } from '@/components/SwapLabel/SwapLabel';
import './DesignateTAsModal.scss';

interface DesignateTAsModalProps {
  isOpen: boolean;
  classId: string | null;
  onClose: () => void;
  /** Called after any change so the page can refresh TA options / roles. */
  onChanged: () => void;
}

const TOGGLE_WIDTHS = [<><DrawnCheck size={14} still /> TA</>, 'Make TA'];

const DesignateTAsModal: React.FC<DesignateTAsModalProps> = ({ isOpen, classId, onClose, onChanged }) => {
  const [rows, setRows] = useState<ApiClassTa[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  /** Whom this dialog has just made a TA: their check draws. Everyone else's is simply there. */
  const [made, setMade] = useState<string | null>(null);
  /** The page has not heard of the last change yet. */
  const dirty = useRef(false);
  const openNow = useRef(isOpen);

  // Each open (and each class switch while open) loads the roster afresh:
  // `loadSeq` numbers those loads and `loadedSeq` is the last one that settled.
  // The modal stays mounted while closed, so compare against the last render.
  const [prevOpen, setPrevOpen] = useState<{ isOpen: boolean; classId: string | null }>({
    isOpen: false,
    classId: null,
  });
  const [loadSeq, setLoadSeq] = useState(0);
  const [loadedSeq, setLoadedSeq] = useState(0);
  if (prevOpen.isOpen !== isOpen || prevOpen.classId !== classId) {
    setPrevOpen({ isOpen, classId });
    if (isOpen && classId) {
      setLoadSeq(loadSeq + 1);
      setError(null);
      setMade(null);
    }
  }
  const loading = loadedSeq !== loadSeq;

  useEffect(() => {
    if (!isOpen || !classId) return;
    let active = true;
    api.getClassTaRoster(classId)
      .then((res) => { if (active) setRows(res.tas); })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : 'Failed to load students'); })
      .finally(() => { if (active) setLoadedSeq(loadSeq); });
    return () => { active = false; };
  }, [isOpen, classId, loadSeq]);

  // The page reads its lists again when the dialog closes, and once more for a change that is
  // answered after that.
  const reportChange = useEffectEvent(() => {
    if (!dirty.current) return;
    dirty.current = false;
    onChanged();
  });
  useEffect(() => {
    openNow.current = isOpen;
    if (!isOpen) reportChange();
  }, [isOpen]);

  const toggle = async (row: ApiClassTa) => {
    if (!classId) return;
    const next = !row.is_ta;
    setPending(row.user_id);
    setError(null);
    setMade(next ? row.user_id : null);
    setRows((prev) => prev.map((r) => (r.user_id === row.user_id ? { ...r, is_ta: next } : r)));
    try {
      await api.setClassTA(classId, row.user_id, next);
      if (openNow.current) dirty.current = true;
      else onChanged();
    } catch (err) {
      // rollback, without a check
      setMade(null);
      setRows((prev) => prev.map((r) => (r.user_id === row.user_id ? { ...r, is_ta: !next } : r)));
      setError(err instanceof Error ? err.message : 'Failed to update TA');
    } finally {
      setPending(null);
    }
  };

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      width={460}
      title="Manage TAs"
      subtitle="Designate enrolled students as TAs for this class. TAs can run meetings and take attendance for teams they're assigned to."
      footer={<Button onClick={onClose}>Done</Button>}
    >
      <div className="designate-modal__list" aria-busy={loading}>
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div className="designate-modal__row" key={i}>
              <span className="designate-modal__avatar" aria-hidden="true">
                <Skeleton circle height={32} />
              </span>
              <div className="designate-modal__person">
                <Skeleton width="50%" height={13} />
                <Skeleton width="70%" height={11} style={{ marginTop: 4 }} />
              </div>
              <Skeleton width={72} height={28} radius={6} />
            </div>
          ))
        ) : rows.length === 0 ? (
          <p className="designate-modal__empty">No enrolled students yet.</p>
        ) : (
          rows.map((r) => (
            <div className="designate-modal__row" key={r.user_id}>
              <span className="designate-modal__avatar" aria-hidden="true">
                {getInitials(r.name || '', r.email || '')}
              </span>
              <div className="designate-modal__person">
                <span className="designate-modal__name">{r.name}</span>
                {r.email && <span className="designate-modal__email">{r.email}</span>}
              </div>
              <button
                type="button"
                className={`designate-modal__toggle ${r.is_ta ? 'is-ta' : ''}`}
                onClick={() => toggle(r)}
                disabled={pending === r.user_id}
              >
                <SwapLabel name={r.is_ta ? 'ta' : 'make'} widest={TOGGLE_WIDTHS}>
                  {r.is_ta ? <><DrawnCheck size={14} still={made !== r.user_id} /> TA</> : 'Make TA'}
                </SwapLabel>
              </button>
            </div>
          ))
        )}
      </div>

      <Alert open={error !== null} tone="error" className="designate-modal__error">{error}</Alert>
    </Modal>
  );
};

export default DesignateTAsModal;
