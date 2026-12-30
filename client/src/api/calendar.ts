import { CalendarSchema, type Scope } from '@app/shared';
import { request } from './http';

export const getCalendar = (from: string, to: string, scope: Scope) =>
  request(CalendarSchema, '/calendar', { query: { from, to, scope } });
