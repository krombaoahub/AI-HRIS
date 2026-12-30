import {
  AttendanceEntrySchema,
  AttendanceTodaySchema,
  type CorrectAttendanceEntryDTO,
  type CreateAttendanceEntryDTO,
  type Scope,
} from '@app/shared';
import { z } from 'zod';
import { request } from './http';

export const getAttendanceToday = () => request(AttendanceTodaySchema, '/attendance/today');
export const timeIn = () =>
  request(AttendanceTodaySchema, '/attendance/time-in', { method: 'POST' });
export const timeOut = () =>
  request(AttendanceTodaySchema, '/attendance/time-out', { method: 'POST' });
export const listAttendance = (scope: Scope, from: string, to: string) =>
  request(z.array(AttendanceEntrySchema), '/attendance', { query: { scope, from, to } });
export const createAttendanceEntry = (body: CreateAttendanceEntryDTO) =>
  request(AttendanceEntrySchema, '/attendance', { method: 'POST', body });
export const correctAttendanceEntry = (id: string, body: CorrectAttendanceEntryDTO) =>
  request(AttendanceEntrySchema, `/attendance/${id}`, { method: 'PATCH', body });
