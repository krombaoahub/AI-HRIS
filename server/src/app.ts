import express from 'express';
import { createAnnouncementController } from './controllers/announcementController';
import { createAttendanceController } from './controllers/attendanceController';
import { createAuthController } from './controllers/authController';
import { createAvatarController } from './controllers/avatarController';
import { createDepartmentController } from './controllers/departmentController';
import { createEmployeeController } from './controllers/employeeController';
import { createHolidayController } from './controllers/holidayController';
import { createLeaveController } from './controllers/leaveController';
import { createOverviewController } from './controllers/overviewController';
import { createSettingsController } from './controllers/settingsController';
import { createWorkLocationController } from './controllers/workLocationController';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { createRequestLogger } from './middleware/requestLogger';
import { createRequireAuth } from './middleware/requireAuth';
import type { DataStore } from './repositories/dataStore';
import { announcementRoutes } from './routes/announcementRoutes';
import { attendanceRoutes } from './routes/attendanceRoutes';
import { authRoutes } from './routes/authRoutes';
import { avatarRoutes } from './routes/avatarRoutes';
import { departmentRoutes } from './routes/departmentRoutes';
import { employeeRoutes } from './routes/employeeRoutes';
import { createGuards } from './routes/guards';
import { holidayRoutes } from './routes/holidayRoutes';
import { leaveRoutes } from './routes/leaveRoutes';
import { overviewRoutes } from './routes/overviewRoutes';
import { settingsRoutes } from './routes/settingsRoutes';
import { workLocationRoutes } from './routes/workLocationRoutes';
import { AnnouncementService } from './services/announcementService';
import { AttendanceService } from './services/attendanceService';
import { AuditService } from './services/auditService';
import { AuthService } from './services/authService';
import { AvatarService } from './services/avatarService';
import { CalendarService } from './services/calendarService';
import type { ServiceContext } from './services/context';
import { DashboardService } from './services/dashboardService';
import { DepartmentService } from './services/departmentService';
import { EmployeeService } from './services/employeeService';
import { HolidayService } from './services/holidayService';
import { LeaveService } from './services/leaveService';
import { SettingsService } from './services/settingsService';
import { WorkLocationService } from './services/workLocationService';
import { LoginThrottle } from './utils/loginThrottle';
import { DEFAULT_SCRYPT_COST } from './utils/password';

const DEFAULT_SESSION_TTL_MS = 12 * 60 * 60 * 1000;

export interface AppDependencies {
  store: DataStore;
  /** Used while the admin has chosen no company time zone. */
  defaultTimeZone: string;
  now?: () => Date;
  scryptCost?: number;
  sessionTtlMs?: number;
  cookieSecure?: boolean;
  logRequest?: (line: string) => void;
}

/** Builds the application; it does not listen. */
export function createApp(deps: AppDependencies): express.Express {
  const now = deps.now ?? (() => new Date());
  const ctx: ServiceContext = {
    store: deps.store,
    defaultTimeZone: deps.defaultTimeZone,
    now,
    scryptCost: deps.scryptCost ?? DEFAULT_SCRYPT_COST,
    sessionTtlMs: deps.sessionTtlMs ?? DEFAULT_SESSION_TTL_MS,
    passwordChangeThrottle: new LoginThrottle(now),
  };
  const authService = new AuthService(ctx);
  const guards = createGuards(createRequireAuth(authService));

  const app = express();
  app.disable('x-powered-by');
  app.disable('etag');
  app.set('query parser', 'simple');
  if (deps.logRequest) app.use(createRequestLogger(deps.logRequest));
  app.use('/api/v1', (_req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    next();
  });
  // Otherwise Express answers OPTIONS itself with 200.
  app.options('*', notFoundHandler);

  const cookieSettings = {
    sessionTtlMs: ctx.sessionTtlMs,
    cookieSecure: deps.cookieSecure ?? false,
  };
  app.use(
    '/api/v1',
    authRoutes(createAuthController(authService, cookieSettings), guards),
    employeeRoutes(createEmployeeController(new EmployeeService(ctx)), guards),
    avatarRoutes(createAvatarController(new AvatarService(ctx)), guards),
    departmentRoutes(createDepartmentController(new DepartmentService(ctx)), guards),
    leaveRoutes(createLeaveController(new LeaveService(ctx)), guards),
    attendanceRoutes(createAttendanceController(new AttendanceService(ctx)), guards),
    holidayRoutes(createHolidayController(new HolidayService(ctx)), guards),
    workLocationRoutes(createWorkLocationController(new WorkLocationService(ctx)), guards),
    announcementRoutes(createAnnouncementController(new AnnouncementService(ctx)), guards),
    overviewRoutes(
      createOverviewController(
        new CalendarService(ctx),
        new DashboardService(ctx),
        new AuditService(ctx),
      ),
      guards,
    ),
    settingsRoutes(createSettingsController(new SettingsService(ctx)), guards),
  );

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
