import { AUDIT_PAGE_SIZE, type AuditListQuery, type AuditPage } from '@app/shared';
import { compareText } from '../utils/sort';
import { requireViewer } from './access';
import type { AuthContext, ServiceContext } from './context';

export class AuditService {
  constructor(private readonly ctx: ServiceContext) {}

  list(auth: AuthContext, query: AuditListQuery): AuditPage {
    const db = this.ctx.store.read();
    requireViewer(db, auth, 'audit.view');
    const matches = db.auditLog
      .filter((item) => query.action === undefined || item.action === query.action)
      .sort((a, b) => compareText(b.at, a.at) || compareText(a.id, b.id));
    const start = ((query.page ?? 1) - 1) * AUDIT_PAGE_SIZE;
    return {
      data: matches.slice(start, start + AUDIT_PAGE_SIZE).map((item) => ({ ...item })),
      total: matches.length,
    };
  }
}
