import {
  AttendanceEntrySchema,
  AttendanceTodaySchema,
  type CorrectAttendanceEntryDTO,
  type CreateAttendanceEntryDTO,
  type Scope,
  type TimeClockDTO,
} from '@app/shared';
import { z } from 'zod';
import { request } from './http';

export const getAttendanceToday = () => request(AttendanceTodaySchema, '/attendance/today');
export const timeIn = (body: TimeClockDTO) =>
  request(AttendanceTodaySchema, '/attendance/time-in', { method: 'POST', body });
export const timeOut = (body: TimeClockDTO) =>
  request(AttendanceTodaySchema, '/attendance/time-out', { method: 'POST', body });
export const listAttendance = (scope: Scope, from: string, to: string) =>
  request(z.array(AttendanceEntrySchema), '/attendance', { query: { scope, from, to } });
export const createAttendanceEntry = (body: CreateAttendanceEntryDTO) =>
  request(AttendanceEntrySchema, '/attendance', { method: 'POST', body });
export const correctAttendanceEntry = (id: string, body: CorrectAttendanceEntryDTO) =>
  request(AttendanceEntrySchema, `/attendance/${id}`, { method: 'PATCH', body });
