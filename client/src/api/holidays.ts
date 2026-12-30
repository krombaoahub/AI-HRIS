import { HolidaySchema, type HolidayInput } from '@app/shared';
import { z } from 'zod';
import { request, requestNoContent } from './http';

export const listHolidays = (year?: number) =>
  request(z.array(HolidaySchema), '/holidays', { query: { year } });
export const createHoliday = (body: HolidayInput) =>
  request(HolidaySchema, '/holidays', { method: 'POST', body });
export const updateHoliday = (id: string, body: HolidayInput) =>
  request(HolidaySchema, `/holidays/${id}`, { method: 'PUT', body });
export const deleteHoliday = (id: string) =>
  requestNoContent(`/holidays/${id}`, { method: 'DELETE' });
