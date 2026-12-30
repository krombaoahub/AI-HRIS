/* Read-only views: calendar, dashboard and audit log. */
import { AuditListQuerySchema, CalendarQuerySchema } from '@app/shared';
import { authOf } from '../middleware/requireAuth';
import type { AuditService } from '../services/auditService';
import type { CalendarService } from '../services/calendarService';
import type { DashboardService } from '../services/dashboardService';
import { asyncHandler } from '../utils/asyncHandler';
import { parseRequest } from '../utils/parseRequest';

export function createOverviewController(
  calendar: CalendarService,
  dashboard: DashboardService,
  audit: AuditService,
) {
  return {
    calendar: asyncHandler((req, res) => {
      const query = parseRequest(CalendarQuerySchema, req.query, 'query');
      res.json({ data: calendar.get(authOf(req), query) });
    }),

    dashboard: asyncHandler((req, res) => {
      res.json({ data: dashboard.get(authOf(req)) });
    }),

    auditLog: asyncHandler((req, res) => {
      const query = parseRequest(AuditListQuerySchema, req.query, 'query');
      // The audit page is the whole body: it carries `total` next to `data`.
      res.json(audit.list(authOf(req), query));
    }),
  };
}
