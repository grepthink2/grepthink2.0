import React, { useState, type Ref } from 'react';
import { Alert } from '@/components/Alert/Alert';
import { Button } from '@/components/Button/Button';
import { Modal } from '@/components/Modal/Modal';
import { useHeld } from '@/components/hooks/usePresence';
import { api } from '@/lib/api';
import { fieldRefusal, isHttpLink, LINK_ERROR } from '@/lib/links';
import { WEEKDAYS, formatMeeting, type TeamMeetingItem } from './taTypes';
import './AddZoomModal.scss';

interface AddZoomModalProps {
  isOpen: boolean;
  team: TeamMeetingItem | null;
  /** Which of the team's weekly meetings (1, 2, …) this slot edits. */
  meetingInWeek?: number;
  onClose: () => void;
  onSaved: (projectId: string, fields: { zoomUrl: string; meetingDay: string | null; meetingTime: string | null }) => void;
  /** Reaches the dialog's sheet while it is on screen. */
  sheetRef?: Ref<HTMLDivElement>;
}

const AddZoomModal: React.FC<AddZoomModalProps> = ({ isOpen, team, meetingInWeek, onClose, onSaved, sheetRef }) => {
  const [zoomUrl, setZoomUrl] = useState('');
  const [meetingDay, setMeetingDay] = useState('');
  const [meetingTime, setMeetingTime] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The page clears its team to close the dialog, which still names it as it leaves.
  const shown = useHeld(team);

  // Seed fields whenever a team is opened. The modal stays mounted while
  // closed, so compare against the open state and team of the last render.
  const [prevOpen, setPrevOpen] = useState<{ isOpen: boolean; team: TeamMeetingItem | null }>({
    isOpen: false,
    team: null,
  });
  if (prevOpen.isOpen !== isOpen || prevOpen.team !== team) {
    setPrevOpen({ isOpen, team });
    if (isOpen && team) {
      setZoomUrl(team.zoomUrl ?? '');
      setMeetingDay(team.meetingDay ?? '');
      setMeetingTime(team.meetingTime ?? '');
      setError(null);
    }
  }

  const handleSave = async () => {
    if (!team) return;
    const link = zoomUrl.trim();
    // The API's rule, checked before sending: a blank clears the link, anything else is a full one.
    if (link && !isHttpLink(link)) {
      setError(LINK_ERROR);
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      const payload = {
        meeting_in_week: meetingInWeek ?? 1,
        zoom_url: link,
        meeting_day: meetingDay || null,
        meeting_time: meetingTime.trim() || null,
      };
      await api.updateProjectMeetingSlot(team.projectId, payload);
      onSaved(team.projectId, {
        zoomUrl: payload.zoom_url,
        meetingDay: payload.meeting_day,
        meetingTime: payload.meeting_time,
      });
      onClose();
    } catch (err) {
      // A 422 on the link carries the API's words in a list, not in the error's message.
      setError(fieldRefusal(err, 'zoom_url') ?? (err instanceof Error ? err.message : 'Failed to save meeting'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const subtitle = [shown?.teamName, formatMeeting(meetingDay, meetingTime)].filter(Boolean).join(' · ');

  return (
    <Modal
      open={isOpen && team !== null}
      onClose={onClose}
      width={460}
      title={shown?.zoomUrl ? 'Edit Zoom link' : 'Add Zoom link'}
      subtitle={subtitle}
      closeDisabled={isSubmitting}
      ref={sheetRef}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>Cancel</Button>
          <Button onClick={() => void handleSave()} loading={isSubmitting} loadingLabel="Saving…">Save link</Button>
        </>
      }
    >
      <div className="zoom-modal__field">
        <label className="zoom-modal__label" htmlFor="zoom-url">Zoom meeting URL</label>
        <input
          id="zoom-url"
          type="url"
          className="zoom-modal__input"
          placeholder="https://zoom.us/j/…"
          maxLength={500} // the API's cap on a Zoom link (meetings_zoom_url_length)
          value={zoomUrl}
          onChange={(e) => setZoomUrl(e.target.value)}
        />
      </div>

      <div className="zoom-modal__row">
        <div className="zoom-modal__field">
          <label className="zoom-modal__label" htmlFor="zoom-day">Meeting day</label>
          <select
            id="zoom-day"
            className="zoom-modal__input"
            value={meetingDay}
            onChange={(e) => setMeetingDay(e.target.value)}
          >
            <option value="">—</option>
            {WEEKDAYS.map((d) => (
              <option key={d} value={d}>{d.charAt(0).toUpperCase() + d.slice(1)}</option>
            ))}
          </select>
        </div>
        <div className="zoom-modal__field">
          <label className="zoom-modal__label" htmlFor="zoom-time">Meeting time</label>
          <input
            id="zoom-time"
            type="text"
            className="zoom-modal__input"
            placeholder="2:00–2:30 PM"
            value={meetingTime}
            onChange={(e) => setMeetingTime(e.target.value)}
          />
        </div>
      </div>

      <Alert open={error !== null} tone="error" className="zoom-modal__error">{error}</Alert>
    </Modal>
  );
};

export default AddZoomModal;
