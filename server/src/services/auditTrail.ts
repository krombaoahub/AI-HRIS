import type { AuditAction } from '@app/shared';
import { randomUUID } from 'crypto';
import type { Database, EmployeeRecord } from '../repositories/dataStore';

export const AUDIT_LIMIT = 10_000;

/** Call inside the same `mutate` as the change. Never pass secrets, leave reasons or notes. */
export function recordAudit(
  draft: Database,
  at: string,
  actor: EmployeeRecord,
  action: AuditAction,
  targetId: string,
  summary: string,
): void {
  draft.auditLog.push({
    id: randomUUID(),
    at,
    actorId: actor.id,
    actorName: actor.name,
    action,
    targetId,
    summary,
  });
  if (draft.auditLog.length > AUDIT_LIMIT) {
    draft.auditLog.splice(0, draft.auditLog.length - AUDIT_LIMIT);
  }
}
