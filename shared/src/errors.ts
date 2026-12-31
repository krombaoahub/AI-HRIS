import { z } from 'zod';

/** HTTP status for every error code. */
export const ERROR_STATUS = {
  VALIDATION_ERROR: 400,
  INVALID_JSON: 400,
  BAD_REQUEST: 400,
  INVALID_CURRENT_PASSWORD: 400,
  INVALID_IMAGE: 400,
  UNAUTHENTICATED: 401,
  INVALID_CREDENTIALS: 401,
  FORBIDDEN: 403,
  SELF_ACTION_FORBIDDEN: 403,
  PASSWORD_CHANGE_REQUIRED: 403,
  ROUTE_NOT_FOUND: 404,
  EMPLOYEE_NOT_FOUND: 404,
  AVATAR_NOT_FOUND: 404,
  DEPARTMENT_NOT_FOUND: 404,
  LEAVE_REQUEST_NOT_FOUND: 404,
  ATTENDANCE_ENTRY_NOT_FOUND: 404,
  HOLIDAY_NOT_FOUND: 404,
  ANNOUNCEMENT_NOT_FOUND: 404,
  WORK_LOCATION_NOT_FOUND: 404,
  EMAIL_TAKEN: 409,
  USERNAME_TAKEN: 409,
  DEPARTMENT_REQUIRED: 409,
  INVALID_POSITION: 409,
  INVALID_MANAGER: 409,
  REPORTING_CYCLE: 409,
  HAS_DIRECT_REPORTS: 409,
  LAST_ADMIN: 409,
  DEPARTMENT_NAME_TAKEN: 409,
  DEPARTMENT_IN_USE: 409,
  POSITION_IN_USE: 409,
  LEAVE_DATE_NOT_ALLOWED: 409,
  NO_WORKING_DAYS: 409,
  LEAVE_OVERLAP: 409,
  INSUFFICIENT_BALANCE: 409,
  LEAVE_ALREADY_DECIDED: 409,
  LEAVE_NOT_CANCELLABLE: 409,
  ALREADY_TIMED_IN: 409,
  NOT_TIMED_IN: 409,
  ATTENDANCE_ENTRY_STALE: 409,
  ATTENDANCE_TIME_INVALID: 409,
  ATTENDANCE_OVERLAP: 409,
  LOCATION_REQUIRED: 409,
  LOCATION_INACCURATE: 409,
  OUTSIDE_WORK_LOCATION: 409,
  HOLIDAY_DATE_TAKEN: 409,
  WORK_LOCATION_NAME_TAKEN: 409,
  PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA_TYPE: 415,
  TOO_MANY_ATTEMPTS: 429,
  INTERNAL_ERROR: 500,
} as const;

export type ErrorCode = keyof typeof ERROR_STATUS;

/** The fixed message of every code. VALIDATION_ERROR uses formatValidationMessage instead. */
export const ERROR_MESSAGES: Record<Exclude<ErrorCode, 'VALIDATION_ERROR'>, string> = {
  INVALID_JSON: 'Request body is not valid JSON',
  BAD_REQUEST: 'The request could not be processed',
  INVALID_CURRENT_PASSWORD: 'Current password is incorrect',
  INVALID_IMAGE: 'The picture must be a JPEG image',
  UNAUTHENTICATED: 'Please sign in to continue',
  INVALID_CREDENTIALS: 'Email, username or password is incorrect',
  FORBIDDEN: 'You do not have permission to do this',
  SELF_ACTION_FORBIDDEN: 'You cannot do this to your own record',
  PASSWORD_CHANGE_REQUIRED: 'Change your temporary password to continue',
  ROUTE_NOT_FOUND: 'Route not found',
  EMPLOYEE_NOT_FOUND: 'Employee not found',
  AVATAR_NOT_FOUND: 'Profile picture not found',
  DEPARTMENT_NOT_FOUND: 'Department not found',
  LEAVE_REQUEST_NOT_FOUND: 'Leave request not found',
  ATTENDANCE_ENTRY_NOT_FOUND: 'Attendance entry not found',
  HOLIDAY_NOT_FOUND: 'Holiday not found',
  ANNOUNCEMENT_NOT_FOUND: 'Announcement not found',
  WORK_LOCATION_NOT_FOUND: 'Work location not found',
  EMAIL_TAKEN: 'Another employee already uses this email',
  USERNAME_TAKEN: 'Another employee already uses this username',
  DEPARTMENT_REQUIRED: 'Choose a department before changing the position',
  INVALID_POSITION: 'The department does not have this position',
  INVALID_MANAGER:
    'The manager must be an active manager, HR or admin, and for an employee a manager of their department if it has one',
  REPORTING_CYCLE: 'This manager would create a loop in the reporting line',
  HAS_DIRECT_REPORTS:
    'Reassign this person\'s direct reports first, or give their department another manager',
  LAST_ADMIN: 'At least one active admin is required',
  DEPARTMENT_NAME_TAKEN: 'A department with this name already exists',
  DEPARTMENT_IN_USE: 'This department still has employees or announcements',
  POSITION_IN_USE: 'An employee still has a position you removed or renamed. Change theirs first',
  LEAVE_DATE_NOT_ALLOWED: 'Leave can start at most 30 days ago and end no later than next year',
  NO_WORKING_DAYS: 'The selected dates contain no working days',
  LEAVE_OVERLAP: 'These dates overlap another pending or approved request',
  INSUFFICIENT_BALANCE: 'Not enough leave balance',
  LEAVE_ALREADY_DECIDED: 'This request is no longer pending',
  LEAVE_NOT_CANCELLABLE: 'This request can no longer be cancelled',
  ALREADY_TIMED_IN: 'You are already timed in',
  NOT_TIMED_IN: 'You are not timed in',
  ATTENDANCE_ENTRY_STALE: 'This entry has been open too long. Ask HR to correct it',
  ATTENDANCE_TIME_INVALID: 'Time out must be after time in, within 24 hours, and not in the future',
  ATTENDANCE_OVERLAP: 'These times overlap another attendance entry',
  LOCATION_REQUIRED:
    'Your location is needed to time in or out. Try again and allow access if the browser asks',
  LOCATION_INACCURATE:
    'Your location is not accurate enough. Turn on Wi-Fi or GPS, or move near a window, and try again',
  OUTSIDE_WORK_LOCATION:
    'You are outside the allowed work area. Move to your workplace and try again, or ask HR',
  HOLIDAY_DATE_TAKEN: 'There is already a holiday on this date',
  WORK_LOCATION_NAME_TAKEN: 'A work location with this name already exists',
  PAYLOAD_TOO_LARGE: 'Request body is too large',
  UNSUPPORTED_MEDIA_TYPE: 'Content-Type must be application/json',
  TOO_MANY_ATTEMPTS: 'Too many failed attempts. Try again later',
  INTERNAL_ERROR: 'An unexpected error occurred',
};

function isErrorCode(value: string): value is ErrorCode {
  return Object.prototype.hasOwnProperty.call(ERROR_STATUS, value);
}

export const ErrorCodeSchema = z
  .string()
  .refine(isErrorCode, 'Unknown error code');

export const ErrorDetailSchema = z.object({ field: z.string(), message: z.string() }).strict();
export type ErrorDetail = z.infer<typeof ErrorDetailSchema>;

export const ApiErrorSchema = z
  .object({
    status: z.number().int(),
    code: ErrorCodeSchema,
    message: z.string(),
    details: z.array(ErrorDetailSchema),
  })
  .strict();
export type ApiError = z.infer<typeof ApiErrorSchema>;

export type RequestLocation = 'body' | 'query' | 'params';

export function toErrorDetails(error: z.ZodError, location: RequestLocation): ErrorDetail[] {
  return error.issues.map((issue) => ({
    field: issue.path.length > 0 ? issue.path.join('.') : location,
    message: issue.message,
  }));
}

export function formatValidationMessage(error: z.ZodError, location: RequestLocation): string {
  return toErrorDetails(error, location)
    .map((detail) => `${detail.field}: ${detail.message}`)
    .join('; ');
}
