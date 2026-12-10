import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle, Copy } from 'lucide-react';
import { Button } from '@components/Button/Button';
import { Input } from '@components/Input/Input';
import { InlineConfirm } from '@components/ConfirmDialog/ConfirmDialog';
import { ApiError, type ApiCalendarFeed } from '@/lib/api';
import { calendarFeedApi as api } from '@/lib/api/calendarFeed';
import { ReadOnlyPreviewError } from '@/lib/previewGuard';
import { useNow } from '@/lib/useNow';
import { feedUrl, lastCheckedText } from './calendarFeedText';

const LOAD_FAILED = "Couldn't load your calendar link.";
const SAVE_FAILED = "Couldn't change your calendar link. Try again.";
const COPY_FAILED = "Couldn't copy the link. Select it and copy it yourself.";

/** The preview's own refusal, or the backend's text for a 503; else `fallback`. */
function messageFor(err: unknown, fallback: string): string {
  if (err instanceof ReadOnlyPreviewError) return err.message;
  if (err instanceof ApiError && err.status === 503 && typeof err.detail === 'string' && err.detail) {
    return err.detail;
  }
  return fallback;
}

type Confirming = 'reset' | 'off' | null;

/**
 * The Calendar section of Settings: a private link that puts the person's TA meetings, team
 * meetings, final reviews and office hours into Google, Apple or Outlook calendars. Off, one button
 * creates it. On, the link with Copy, how to subscribe in each app, when a calendar app last read it,
 * and Reset link and Turn off, each confirmed in place (Settings is already a dialog). Mounted while
 * the section is shown, so each visit reads the link again.
 */
const CalendarFeed: React.FC = () => {
  const [feed, setFeed] = useState<ApiCalendarFeed | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<Confirming>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null);
  const now = useNow(60_000);
  // Focus goes to the heading when the control that had it goes away (a confirm row, Create).
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let cancelled = false;
    api.getCalendarFeed().then(
      (res) => {
        if (!cancelled) setFeed(res);
      },
      (err: unknown) => {
        if (!cancelled) setLoadError(messageFor(err, LOAD_FAILED));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const retry = () => {
    headingRef.current?.focus();
    setLoadError(null);
    setAttempt((n) => n + 1);
  };

  const change = async (request: () => Promise<ApiCalendarFeed | void>) => {
    setBusy(true);
    setError(null);
    setCopied(null);
    try {
      const next = await request();
      setFeed(next ?? { enabled: false, path: null, last_fetched_at: null });
      setConfirming(null);
      headingRef.current?.focus();
    } catch (err) {
      setError(messageFor(err, SAVE_FAILED));
    } finally {
      setBusy(false);
    }
  };

  const url = feed?.enabled && feed.path ? feedUrl(feed.path) : null;

  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied('yes');
    } catch {
      setCopied('failed');
    }
  };

  const cancelConfirm = () => {
    setConfirming(null);
    setError(null);
  };

  return (
    <>
      <h3 ref={headingRef} tabIndex={-1} className="settings-modal__section-title">
        Calendar
      </h3>
      <p className="settings-modal__section-subtitle">
        Subscribe to your TA meetings, team meetings, final reviews and office hours in Google, Apple or Outlook
        calendars. Anyone with the link can see them, so keep it to yourself.
      </p>
      {feed ? (
        url ? (
          <>
            <div className="settings-modal__calendar-link">
              <Input
                label="Your calendar link"
                value={url}
                readOnly
                onFocus={(e) => e.currentTarget.select()}
              />
              <Button variant="outline" iconLeft={<Copy size={16} />} onClick={() => void copy()}>
                Copy
              </Button>
            </div>
            {copied === 'yes' && (
              <p className="settings-modal__feedback settings-modal__feedback--success" role="status">
                <CheckCircle size={15} />
                Link copied.
              </p>
            )}
            {copied === 'failed' && (
              <p className="settings-modal__feedback settings-modal__feedback--error" role="alert">
                <AlertCircle size={15} />
                {COPY_FAILED}
              </p>
            )}
            <ul className="settings-modal__calendar-steps">
              <li>
                <strong>Google Calendar</strong> (on the website): Other calendars → From URL, then paste the link.
              </li>
              <li>
                <strong>Apple Calendar</strong>: File → New Calendar Subscription, then paste the link.
              </li>
              <li>
                <strong>Outlook</strong>: Add calendar → Subscribe from web, then paste the link.
              </li>
            </ul>
            <p className="settings-modal__pref-status">
              Last checked by your calendar app: {lastCheckedText(feed.last_fetched_at, now)}
            </p>
            {confirming === 'reset' ? (
              <InlineConfirm
                message="Reset your calendar link? The old link stops working, and each calendar app needs the new one."
                confirmLabel="Reset link"
                busyLabel="Resetting…"
                busy={busy}
                onConfirm={() => void change(() => api.createCalendarFeed())}
                onCancel={cancelConfirm}
              />
            ) : confirming === 'off' ? (
              <InlineConfirm
                message="Turn off your calendar link? Calendars subscribed to it stop updating."
                confirmLabel="Turn off"
                busyLabel="Turning off…"
                busy={busy}
                onConfirm={() => void change(() => api.deleteCalendarFeed())}
                onCancel={cancelConfirm}
              />
            ) : (
              <div className="settings-modal__calendar-actions">
                <Button variant="outline" size="sm" onClick={() => setConfirming('reset')}>
                  Reset link
                </Button>
                <Button variant="danger-ghost" size="sm" onClick={() => setConfirming('off')}>
                  Turn off
                </Button>
              </div>
            )}
          </>
        ) : (
          <div className="settings-modal__calendar-actions">
            <Button
              loading={busy}
              loadingLabel="Creating…"
              onClick={() => void change(() => api.createCalendarFeed())}
            >
              Create calendar link
            </Button>
          </div>
        )
      ) : loadError ? (
        <>
          <p className="settings-modal__feedback settings-modal__feedback--error" role="alert">
            <AlertCircle size={15} />
            {loadError}
          </p>
          <button type="button" className="settings-modal__retry" onClick={retry}>
            Try again
          </button>
        </>
      ) : (
        <p className="settings-modal__pref-status" role="status">
          Loading…
        </p>
      )}
      {error && (
        <p className="settings-modal__feedback settings-modal__feedback--error" role="alert">
          <AlertCircle size={15} />
          {error}
        </p>
      )}
    </>
  );
};

export default CalendarFeed;
