import { AuditPageSchema, type AuditAction } from '@app/shared';
import { requestBody } from './http';

export const getAuditLog = (page: number, action?: AuditAction) =>
  requestBody(AuditPageSchema, '/audit-log', { query: { action, page } });
