import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Alert } from '@/components/Alert/Alert';
import { Button } from '@/components/Button/Button';
import { Checkbox } from '@/components/Checkbox/Checkbox';
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog';
import { Fold, FoldList } from '@/components/Fold/Fold';
import { useHeld } from '@/components/hooks/usePresence';
import { Input } from '@/components/Input/Input';
import type { Turn } from '@/components/hooks/useTurn';
import { Modal } from '@/components/Modal/Modal';
import { useModalTurn } from '@/components/Modal/useModalTurn';
import { Select } from '@/components/Select/Select';
import { Spinner } from '@/components/Spinner/Spinner';
import { Textarea } from '@/components/Textarea/Textarea';
import { api, type ApiOfficeHours, type ApiWeekday } from '@/lib/api';
import { useNow } from '@/lib/useNow';
import { announceScheduleChanged } from '@features/schedule/scheduleChanged';
import { viewerZone, zoneLabel } from '@features/schedule/scheduleModel';
import {
  DURATIONS,
  EMPTY_FORM,
  LOCATION_MAX,
  MAX_SLOTS,
  NOTE_MAX,
  WEEKDAYS,
  cancellationsToSend,
  changesOf,
  fmtLength,
  fmtOccurrence,
  formOf,
  openOccurrences,
  problemOf,
  slotWhen,
  toInput,
  validate,
  type OfficeHoursErrors,
  type OfficeHoursForm,
} from './officeHoursModel';
import './officeHours.scss';

export interface OfficeHoursModalProps {
  open: boolean;
  onClose: () => void;
  classId: string;
  /** The class's school's zone: start times are typed in it. */
  schoolZone: string;
  /** The caller's role in the class. The instructor also sees the TAs' office hours, each with Remove. */
  role: 'instructor' | 'ta';
  /** Pin the clock (tests). */
  now?: Date;
  /** The viewer's zone. @default the browser's */
  zone?: string;
}

type View = { kind: 'list' } | { kind: 'form'; slot: ApiOfficeHours | null } | { kind: 'dates'; slot: ApiOfficeHours };

interface Loaded {
  key: string;
  slots: ApiOfficeHours[] | null;
}

const LIST: View = { kind: 'list' };

/**
 * "Your office hours": the caller's weekly slots, an add/edit form, Delete with a confirm, and per slot
 * "Cancel dates", a checklist of its upcoming meetings saved in one request. The instructor also sees
 * the TAs' slots and may remove one. The form and the dates are views of their own, which the dialog turns to and back
 * from (its arrow, Cancel, a save). Each save updates the list in place (a new slot folds in, a deleted
 * one folds away) and tells the Home week to load again. Every opening starts on the list; closing
 * changes nothing, so the dialog leaves as it was. Loaded through lib/lazyModal.ts from OfficeHoursButton.
 */
export default function OfficeHoursModal({ open, onClose, classId, schoolZone, role, now: fixedNow, zone }: OfficeHoursModalProps) {
  const now = useNow(60000, fixedNow);
  const vz = zone ?? viewerZone();
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [view, setView] = useState<View>(LIST);
  /** Which way the last change of view went. None as the list loads, which is not a view of its own. */
  const [turn, setTurn] = useState<Turn>();
  const [removing, setRemoving] = useState<ApiOfficeHours | null>(null);
  const [busy, setBusy] = useState(false);
  // The slot in question; the question keeps its words while it leaves.
  const asked = useHeld(removing);
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setView(LIST);
      setTurn(undefined);
      setAttempt(attempt + 1);
    }
  }
  const key = `${classId} ${attempt}`;

  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    const show = (loadedSlots: ApiOfficeHours[] | null) => {
      if (!live) return;
      setLoaded({ key, slots: loadedSlots });
      setTurn(undefined);
    };
    api.listOfficeHours(classId).then((res) => show(res.office_hours), () => show(null));
    return () => { live = false; };
  }, [open, key, classId]);

  // The last list stays on screen while it loads again; a failure with nothing to show is an error.
  const slots = loaded?.slots ?? null;
  const settled = loaded?.key === key;
  const status = slots ? 'ready' : settled ? 'error' : 'loading';

  const shown = view.kind === 'list' ? `list ${status}` : `${view.kind} ${view.slot?.id ?? 'new'}`;
  const sheetRef = useModalTurn({ view: shown, turn, open });
  const turnTo = (next: View) => {
    setView(next);
    setTurn(next.kind === 'list' ? 'back' : 'next');
  };

  const saved = (slot: ApiOfficeHours) => {
    setLoaded((prev) => {
      const list = prev?.slots ?? [];
      const next = list.some((s) => s.id === slot.id) ? list.map((s) => (s.id === slot.id ? slot : s)) : [...list, slot];
      return { key: prev?.key ?? '', slots: next };
    });
    announceScheduleChanged(classId);
    turnTo(LIST);
  };

  const removed = (id: string) => {
    setLoaded((prev) => ({ key: prev?.key ?? '', slots: (prev?.slots ?? []).filter((s) => s.id !== id) }));
    announceScheduleChanged(classId);
    setRemoving(null);
  };

  const mine = (slots ?? []).filter((s) => s.host?.you);
  const theirs = role === 'instructor' ? (slots ?? []).filter((s) => !s.host?.you) : [];
  const atCap = mine.length >= MAX_SLOTS;

  let body: ReactNode = null;
  let footer;
  let title = 'Your office hours';
  if (view.kind === 'form') {
    title = view.slot ? 'Edit office hours' : 'Add office hours';
    body = (
      <SlotForm
        key={view.slot?.id ?? 'new'}
        classId={classId}
        slot={view.slot}
        schoolZone={schoolZone}
        now={now}
        onBusy={setBusy}
        onSaved={saved}
        onCancel={() => turnTo(LIST)}
      />
    );
    footer = (
      <>
        <Button variant="outline" onClick={() => turnTo(LIST)} disabled={busy}>Cancel</Button>
        <Button type="submit" form="gt-oh-form" loading={busy} loadingLabel="Saving…">
          {view.slot ? 'Save changes' : 'Add office hours'}
        </Button>
      </>
    );
  } else if (view.kind === 'dates') {
    title = 'Cancel dates';
    body = (
      <CancelDates
        key={view.slot.id}
        slot={view.slot}
        zone={vz}
        schoolZone={schoolZone}
        now={now}
        onBusy={setBusy}
        onSaved={saved}
      />
    );
    footer = (
      <Button type="submit" form="gt-oh-dates" loading={busy} loadingLabel="Saving…" disabled={!view.slot.occurrences.length}>
        Save dates
      </Button>
    );
  } else {
    footer = <Button variant="outline" onClick={onClose}>Done</Button>;
  }

  let list;
  if (status === 'loading') {
    list = <div className="gt-oh__state"><Spinner label="Loading office hours" /></div>;
  } else if (status === 'error') {
    list = (
      <Alert tone="error" title="Couldn’t load office hours" actions={<Button size="sm" variant="outline" onClick={() => setAttempt((n) => n + 1)}>Try again</Button>}>
        Check your connection and try again.
      </Alert>
    );
  } else {
    list = (
      <div className="gt-oh">
        <section className="gt-oh__section" aria-labelledby="gt-oh-mine">
          <div className="gt-oh__head">
            <h3 id="gt-oh-mine" className="gt-oh__title">Yours</h3>
            <Button size="sm" variant="outline" disabled={atCap} onClick={() => turnTo({ kind: 'form', slot: null })}>
              Add office hours
            </Button>
          </div>
          <p className="gt-oh__hint">
            Everyone in the class sees them on their schedule, every week through the end of the term.
          </p>
          {atCap && <p className="gt-oh__hint">You can post at most {MAX_SLOTS} office hours in a class.</p>}
          <FoldList
            className="gt-oh__list"
            items={mine}
            itemKey={(slot) => slot.id}
            empty={<p className="gt-oh__empty">You haven’t posted office hours in this class yet.</p>}
            renderItem={(slot) => (
              <SlotRow slot={slot} zone={vz} schoolZone={schoolZone} now={now}>
                <Button size="sm" variant="ghost" onClick={() => turnTo({ kind: 'form', slot })}>Edit</Button>
                <Button size="sm" variant="ghost" onClick={() => turnTo({ kind: 'dates', slot })}>Cancel dates</Button>
                <Button size="sm" variant="danger-ghost" onClick={() => setRemoving(slot)}>Delete</Button>
              </SlotRow>
            )}
          />
        </section>
        {role === 'instructor' && (
          <section className="gt-oh__section" aria-labelledby="gt-oh-tas">
            <h3 id="gt-oh-tas" className="gt-oh__title">TAs’ office hours</h3>
            <FoldList
              className="gt-oh__list"
              items={theirs}
              itemKey={(slot) => slot.id}
              empty={<p className="gt-oh__empty">No TA has posted office hours yet.</p>}
              renderItem={(slot) => (
                <SlotRow slot={slot} zone={vz} schoolZone={schoolZone} now={now} showHost>
                  <Button size="sm" variant="danger-ghost" onClick={() => setRemoving(slot)}>Remove</Button>
                </SlotRow>
              )}
            />
          </section>
        )}
      </div>
    );
  }

  const removingOwn = asked?.host?.you ?? false;
  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        closeDisabled={busy}
        title={title}
        subtitle={view.kind === 'list' ? undefined : viewSubtitle(view, vz, schoolZone, now)}
        footer={footer}
        ref={sheetRef}
        glideKey={shown}
        onBack={view.kind === 'list' ? undefined : () => turnTo(LIST)}
        backLabel="Back to your office hours"
      >
        {/* Under the form and the dates too, unseen: a slot added there folds in as the list comes back. */}
        <div hidden={view.kind !== 'list'}>{list}</div>
        {body}
      </Modal>
      <ConfirmDialog
        open={removing !== null}
        destructive
        title={removingOwn ? 'Delete these office hours?' : `Remove ${asked?.host?.name ?? 'this TA'}’s office hours?`}
        message="Every week of them leaves the class’s schedule."
        confirmLabel={removingOwn ? 'Delete' : 'Remove'}
        busyLabel={removingOwn ? 'Deleting…' : 'Removing…'}
        onConfirm={async () => {
          if (!removing) return;
          await api.deleteOfficeHours(removing.id);
          removed(removing.id);
        }}
        onCancel={() => setRemoving(null)}
      />
    </>
  );
}

function viewSubtitle(view: View, zone: string, schoolZone: string, now: Date): string | undefined {
  if (view.kind === 'dates') {
    const when = slotWhen(view.slot, zone, schoolZone, now);
    return `${when.day} · ${when.time}`;
  }
  return undefined;
}

function SlotRow({
  slot, zone, schoolZone, now, showHost = false, children,
}: {
  slot: ApiOfficeHours;
  zone: string;
  schoolZone: string;
  now: Date;
  showHost?: boolean;
  children: ReactNode;
}) {
  const when = slotWhen(slot, zone, schoolZone, now);
  const called = slot.cancelled_days.length;
  return (
    <div className="gt-oh-row">
      <div className="gt-oh-row__main">
        {showHost && slot.host && <span className="gt-oh-row__host">{slot.host.name}</span>}
        <span className="gt-oh-row__when">
          <span className="gt-oh-row__day">{when.day}</span> · {when.time} · {fmtLength(slot.duration_minutes)}
        </span>
        {when.campus && <span className="gt-oh-row__campus">Campus time: {when.campus}</span>}
        <span className="gt-oh-row__place">
          {[slot.location, slot.zoom_url ? 'Zoom' : null].filter(Boolean).join(' · ')}
        </span>
        {slot.note && <p className="gt-oh-row__note">{slot.note}</p>}
        {called > 0 && (
          <span className="gt-oh-row__called">{called === 1 ? '1 week cancelled' : `${called} weeks cancelled`}</span>
        )}
      </div>
      <div className="gt-oh-row__actions">{children}</div>
    </div>
  );
}

function SlotForm({
  classId, slot, schoolZone, now, onBusy, onSaved, onCancel,
}: {
  classId: string;
  slot: ApiOfficeHours | null;
  schoolZone: string;
  now: Date;
  onBusy: (busy: boolean) => void;
  onSaved: (slot: ApiOfficeHours) => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState<OfficeHoursForm>(() => (slot ? formOf(slot) : EMPTY_FORM));
  const [tried, setTried] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const errors: OfficeHoursErrors = tried ? validate(form) : {};
  const set = <K extends keyof OfficeHoursForm>(field: K, value: OfficeHoursForm[K]) => setForm((f) => ({ ...f, [field]: value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    setProblem(null);
    if (Object.keys(validate(form)).length) return;
    if (slot) {
      const changes = changesOf(slot, form);
      if (!Object.keys(changes).length) {
        onCancel();
        return;
      }
    }
    onBusy(true);
    try {
      const out = slot
        ? await api.updateOfficeHours(slot.id, changesOf(slot, form))
        : await api.createOfficeHours(classId, toInput(form));
      onSaved(out);
    } catch (err) {
      setProblem(problemOf(err, 'Couldn’t save your office hours. Try again.'));
    } finally {
      onBusy(false);
    }
  };

  const campus = zoneLabel(schoolZone, now);
  return (
    <form id="gt-oh-form" className="gt-oh-form" noValidate onSubmit={(e) => void submit(e)}>
      {/* One box, so that the space beside a line that folds is the line's own. */}
      <div>
        <Alert tone="error" open={problem !== null} className="gt-oh-form__problem">{problem}</Alert>
        <div className="gt-oh-form__row">
          <Select
            label="Day"
            value={form.day}
            onChange={(e) => set('day', e.target.value as ApiWeekday)}
            options={WEEKDAYS.map((d) => ({ value: d.value, label: d.label }))}
          />
          <Input
            label="Starts at"
            type="time"
            value={form.start}
            onChange={(e) => set('start', e.target.value)}
            helperText={`Campus time (${campus})`}
            error={errors.start}
          />
          <Select
            label="Length"
            value={String(form.duration)}
            onChange={(e) => set('duration', Number(e.target.value))}
            options={DURATIONS.map((m) => ({ value: String(m), label: fmtLength(m) }))}
          />
        </div>
        <Fold open={slot !== null && form.day !== slot.day_of_week && slot.cancelled_days.length > 0}>
          <p className="gt-oh__hint gt-oh-form__clears">A new day clears the dates you cancelled.</p>
        </Fold>
      </div>
      <Input
        label="Room"
        optional
        value={form.location}
        onChange={(e) => set('location', e.target.value)}
        maxLength={LOCATION_MAX}
        helperText="A room, a Zoom link, or both."
        error={errors.location ?? errors.place}
      />
      <Input
        label="Zoom link"
        optional
        type="url"
        inputMode="url"
        value={form.zoomUrl}
        onChange={(e) => set('zoomUrl', e.target.value)}
        placeholder="https://ucsc.zoom.us/j/…"
        error={errors.zoomUrl}
      />
      <Textarea
        label="Note"
        optional
        rows={2}
        value={form.note}
        onChange={(e) => set('note', e.target.value)}
        maxLength={NOTE_MAX}
        error={errors.note}
      />
    </form>
  );
}

function CancelDates({
  slot, zone, schoolZone, now, onBusy, onSaved,
}: {
  slot: ApiOfficeHours;
  zone: string;
  schoolZone: string;
  now: Date;
  onBusy: (busy: boolean) => void;
  onSaved: (slot: ApiOfficeHours) => void;
}) {
  const [days, setDays] = useState<Set<string>>(() => new Set(slot.cancelled_days));
  const [problem, setProblem] = useState<string | null>(null);
  const when = slotWhen(slot, zone, schoolZone, now);

  const toggle = (day: string, on: boolean) =>
    setDays((prev) => {
      const next = new Set(prev);
      if (on) next.add(day);
      else next.delete(day);
      return next;
    });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setProblem(null);
    onBusy(true);
    try {
      onSaved(await api.setOfficeHoursCancellations(slot.id, cancellationsToSend(slot, days, schoolZone, now)));
    } catch (err) {
      setProblem(problemOf(err, 'Couldn’t save the dates. Try again.'));
    } finally {
      onBusy(false);
    }
  };

  const open = openOccurrences(slot, schoolZone, now);
  if (!open.length) {
    return <p className="gt-oh__empty">These office hours have no meetings left this term.</p>;
  }
  return (
    <form id="gt-oh-dates" className="gt-oh-dates" onSubmit={(e) => void submit(e)}>
      <div>
        <Alert tone="error" open={problem !== null} className="gt-oh-dates__problem">{problem}</Alert>
        <p className="gt-oh__hint">Tick the weeks you can’t hold them. Students see those weeks as cancelled.</p>
      </div>
      {when.campus && <p className="gt-oh__hint">Times in your zone; campus time is {when.campus}.</p>}
      <fieldset className="gt-oh-dates__list">
        <legend className="gt-oh__sr">Cancelled weeks</legend>
        {open.map((o) => (
          <Checkbox
            key={o.day}
            label={fmtOccurrence(o.starts_at, zone)}
            checked={days.has(o.day)}
            onChange={(e) => toggle(o.day, e.target.checked)}
          />
        ))}
      </fieldset>
    </form>
  );
}
