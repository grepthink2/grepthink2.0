/** Settings' Calendar section: the subscription link, made, copied, reset and turned off. */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiCalendarFeed } from '@/lib/api';

const NOW = new Date('2026-11-10T20:00:00Z');
vi.mock('@/lib/useNow', () => ({ useNow: () => NOW }));
vi.mock('@/lib/supabaseClient', () => ({ supabase: {} }));
const api = vi.hoisted(() => ({
  getCalendarFeed: vi.fn(),
  createCalendarFeed: vi.fn(),
  deleteCalendarFeed: vi.fn(),
}));
vi.mock('@/lib/api/calendarFeed', () => ({ calendarFeedApi: api }));

import { ApiError } from '@/lib/api';
import { ReadOnlyPreviewError } from '@/lib/previewGuard';
import CalendarFeed from '../CalendarFeed';
import { feedUrl, lastCheckedText } from '../calendarFeedText';

const OFF: ApiCalendarFeed = { enabled: false, path: null, last_fetched_at: null };
const ON: ApiCalendarFeed = { enabled: true, path: '/api/calendar/u1.sig-one.ics', last_fetched_at: null };
const NEW: ApiCalendarFeed = { enabled: true, path: '/api/calendar/u1.sig-two.ics', last_fetched_at: null };
const link = (path: string) => `${window.location.origin}${path}`;

beforeEach(() => vi.resetAllMocks());
afterEach(() => vi.unstubAllGlobals());

describe('CalendarFeed', () => {
  it('offers to create the link while it is off, then shows it', async () => {
    api.getCalendarFeed.mockResolvedValue(OFF);
    api.createCalendarFeed.mockResolvedValue(ON);
    render(<CalendarFeed />);

    await userEvent.click(await screen.findByRole('button', { name: 'Create calendar link' }));

    expect(api.createCalendarFeed).toHaveBeenCalledTimes(1);
    expect(await screen.findByLabelText('Your calendar link')).toHaveValue(link(ON.path!));
    expect(screen.getByText(/Other calendars → From URL/)).toBeInTheDocument();
    expect(screen.getByText(/File → New Calendar Subscription/)).toBeInTheDocument();
    expect(screen.getByText(/Add calendar → Subscribe from web/)).toBeInTheDocument();
    expect(screen.getByText('Last checked by your calendar app: Not checked yet')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Calendar' })).toHaveFocus();
  });

  it('says how long ago a calendar app last read the link', async () => {
    api.getCalendarFeed.mockResolvedValue({ ...ON, last_fetched_at: '2026-11-10T18:00:00Z' });
    render(<CalendarFeed />);

    expect(await screen.findByText('Last checked by your calendar app: 2 hours ago')).toBeInTheDocument();
  });

  it('copies the link', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    api.getCalendarFeed.mockResolvedValue(ON);
    render(<CalendarFeed />);

    await userEvent.click(await screen.findByRole('button', { name: 'Copy' }));

    expect(writeText).toHaveBeenCalledWith(link(ON.path!));
    expect(await screen.findByRole('status')).toHaveTextContent('Link copied.');
  });

  it('says when the link cannot be copied', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: vi.fn().mockRejectedValue(new Error('no')) } });
    api.getCalendarFeed.mockResolvedValue(ON);
    render(<CalendarFeed />);

    await userEvent.click(await screen.findByRole('button', { name: 'Copy' }));

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't copy the link");
  });

  it('resets the link after a confirm, and shows the new one', async () => {
    api.getCalendarFeed.mockResolvedValue(ON);
    api.createCalendarFeed.mockResolvedValue(NEW);
    render(<CalendarFeed />);

    await userEvent.click(await screen.findByRole('button', { name: 'Reset link' }));
    expect(screen.getByRole('group')).toHaveTextContent('The old link stops working');
    expect(api.createCalendarFeed).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Reset link' }));

    await waitFor(() => expect(screen.getByLabelText('Your calendar link')).toHaveValue(link(NEW.path!)));
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
  });

  it('keeps the link when the reset is cancelled', async () => {
    api.getCalendarFeed.mockResolvedValue(ON);
    render(<CalendarFeed />);

    await userEvent.click(await screen.findByRole('button', { name: 'Reset link' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(api.createCalendarFeed).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Reset link' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Calendar' })).toHaveFocus(); // Cancel has gone
  });

  it('turns the link off after a confirm', async () => {
    api.getCalendarFeed.mockResolvedValue(ON);
    api.deleteCalendarFeed.mockResolvedValue(undefined);
    render(<CalendarFeed />);

    await userEvent.click(await screen.findByRole('button', { name: 'Turn off' }));
    expect(screen.getByRole('group')).toHaveTextContent('Calendars subscribed to it stop updating');
    await userEvent.click(screen.getByRole('button', { name: 'Turn off' }));

    expect(api.deleteCalendarFeed).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('button', { name: 'Create calendar link' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Your calendar link')).not.toBeInTheDocument();
  });

  it('keeps the confirm open with an error when turning off fails', async () => {
    api.getCalendarFeed.mockResolvedValue(ON);
    api.deleteCalendarFeed.mockRejectedValue(new ApiError(500, 'Internal server error', 'failed'));
    render(<CalendarFeed />);

    await userEvent.click(await screen.findByRole('button', { name: 'Turn off' }));
    await userEvent.click(screen.getByRole('button', { name: 'Turn off' }));

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't change your calendar link. Try again.");
    expect(screen.getByRole('group')).toBeInTheDocument();
    expect(screen.getByLabelText('Your calendar link')).toHaveValue(link(ON.path!));
  });

  it("shows the backend's own words for a 503 and the preview's refusal", async () => {
    api.getCalendarFeed.mockResolvedValue(OFF);
    api.createCalendarFeed
      .mockRejectedValueOnce(new ApiError(503, 'Calendar links are not available right now', 'failed'))
      .mockRejectedValueOnce(new ReadOnlyPreviewError());
    render(<CalendarFeed />);

    await userEvent.click(await screen.findByRole('button', { name: 'Create calendar link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Calendar links are not available right now');
    await userEvent.click(screen.getByRole('button', { name: 'Create calendar link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(new ReadOnlyPreviewError().message);
  });

  it('offers a retry when the link cannot load', async () => {
    api.getCalendarFeed.mockRejectedValueOnce(new Error('500')).mockResolvedValue(OFF);
    render(<CalendarFeed />);

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your calendar link.");
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('button', { name: 'Create calendar link' })).toBeInTheDocument();
  });
});

describe('feedUrl', () => {
  it("puts the path on the API's origin, else on the page's", () => {
    expect(feedUrl('/api/calendar/t.ics', 'https://api.example.com')).toBe('https://api.example.com/api/calendar/t.ics');
    expect(feedUrl('/api/calendar/t.ics', '')).toBe(`${window.location.origin}/api/calendar/t.ics`);
  });
});

describe('lastCheckedText', () => {
  it.each([
    [null, 'Not checked yet'],
    ['not a date', 'Not checked yet'],
    ['2026-11-10T19:59:30Z', 'just now'],
    ['2026-11-10T19:59:00Z', '1 minute ago'],
    ['2026-11-10T19:55:00Z', '5 minutes ago'],
    ['2026-11-10T18:59:00Z', '1 hour ago'],
    ['2026-11-08T20:00:00Z', '2 days ago'],
  ])('%s reads %s', (iso, text) => {
    expect(lastCheckedText(iso, NOW)).toBe(text);
  });
});
