/**
 * The calendar subscription link. Not spread into the `api` object in lib/api.ts, which the shell
 * carries in the first download: only Settings' Calendar section, a lazy chunk, calls these, so
 * they load with it.
 */
import { apiRequest } from './client';
import type { ApiCalendarFeed } from './types';

export const calendarFeedApi = {
  /** The signed-in user's calendar link: whether it is on, its path, and when a calendar app last read it. */
  getCalendarFeed: async () => {
    return apiRequest<ApiCalendarFeed>('/api/calendar/feed');
  },

  /** Turns the link on, or replaces it with a new one: the old link stops working. */
  createCalendarFeed: async () => {
    return apiRequest<ApiCalendarFeed>('/api/calendar/feed', { method: 'POST' });
  },

  /** Turns the link off (204): calendars subscribed to it stop updating. */
  deleteCalendarFeed: async () => {
    return apiRequest<void>('/api/calendar/feed', { method: 'DELETE' });
  },
};
