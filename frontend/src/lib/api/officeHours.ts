/** Office hours: endpoint methods spread into the `api` object in lib/api.ts. */
import { apiRequest } from './client';
import type { ApiOfficeHours, OfficeHoursInput } from './types';

export const officeHoursApi = {
  /** Every host's weekly office hours in a class, with their meetings from today on (anyone in the class). */
  listOfficeHours: async (classId: string) => {
    return apiRequest<{ office_hours: ApiOfficeHours[] }>(`/api/classes/${classId}/office-hours`);
  },

  /** The class instructor or a class TA posts office hours they host. 409 past 10 in a class. */
  createOfficeHours: async (classId: string, input: OfficeHoursInput) => {
    return apiRequest<ApiOfficeHours>(`/api/classes/${classId}/office-hours`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  /** The host changes the fields sent. A new day of the week drops the cancelled dates from today on. */
  updateOfficeHours: async (officeHourId: string, changes: Partial<OfficeHoursInput>) => {
    return apiRequest<ApiOfficeHours>(`/api/office-hours/${officeHourId}`, {
      method: 'PATCH',
      body: JSON.stringify(changes),
    });
  },

  /** The host, or the class instructor, removes a slot (204). */
  deleteOfficeHours: async (officeHourId: string) => {
    return apiRequest<void>(`/api/office-hours/${officeHourId}`, { method: 'DELETE' });
  },

  /** The host sets every day called off from today on ('YYYY-MM-DD'); the days left out are restored. */
  setOfficeHoursCancellations: async (officeHourId: string, days: string[]) => {
    return apiRequest<ApiOfficeHours>(`/api/office-hours/${officeHourId}/cancellations`, {
      method: 'PUT',
      body: JSON.stringify({ days }),
    });
  },
};
