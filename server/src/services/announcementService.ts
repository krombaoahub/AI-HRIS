import { canUseAudience, type Announcement, type AnnouncementInput } from '@app/shared';
import { randomUUID } from 'crypto';
import type { AnnouncementRecord, Database, EmployeeRecord } from '../repositories/dataStore';
import { AppError } from '../utils/appError';
import { compareText } from '../utils/sort';
import { canManageAnnouncement, canSeeAnnouncement, requireViewer } from './access';
import { recordAudit } from './auditTrail';
import { timestamp, type AuthContext, type ServiceContext } from './context';
import { toAnnouncement } from './mappers';

/** Visible to the viewer, newest first. */
export function visibleAnnouncements(
  db: Readonly<Database>,
  viewer: EmployeeRecord,
): AnnouncementRecord[] {
  return db.announcements
    .filter((item) => canSeeAnnouncement(viewer, item))
    .sort((a, b) => compareText(b.createdAt, a.createdAt) || compareText(a.id, b.id));
}

function findManageable(
  db: Readonly<Database>,
  viewer: EmployeeRecord,
  id: string,
): AnnouncementRecord {
  const announcement = db.announcements.find((item) => item.id === id);
  if (!announcement || !canSeeAnnouncement(viewer, announcement)) {
    throw new AppError('ANNOUNCEMENT_NOT_FOUND');
  }
  if (!canManageAnnouncement(viewer, announcement)) throw new AppError('FORBIDDEN');
  return announcement;
}

function requireUsableAudience(
  db: Database,
  viewer: EmployeeRecord,
  { audience }: AnnouncementInput,
): void {
  if (!canUseAudience(viewer, audience)) throw new AppError('FORBIDDEN');
  if (
    audience.type === 'departments' &&
    !audience.departmentIds.every((id) => db.departments.some((item) => item.id === id))
  ) {
    throw new AppError('DEPARTMENT_NOT_FOUND');
  }
}

export class AnnouncementService {
  constructor(private readonly ctx: ServiceContext) {}

  list(auth: AuthContext): Announcement[] {
    const db = this.ctx.store.read();
    const viewer = requireViewer(db, auth);
    return visibleAnnouncements(db, viewer).map((item) => toAnnouncement(db, viewer, item));
  }

  create(auth: AuthContext, input: AnnouncementInput): Promise<Announcement> {
    return this.ctx.store.mutate((draft) => {
      const viewer = requireViewer(draft, auth, 'announcements.manageDepartment');
      requireUsableAudience(draft, viewer, input);
      const at = timestamp(this.ctx);
      const announcement: AnnouncementRecord = {
        ...input,
        id: randomUUID(),
        authorId: viewer.id,
        createdAt: at,
        updatedAt: at,
      };
      draft.announcements.push(announcement);
      recordAudit(
        draft,
        at,
        viewer,
        'announcement.created',
        announcement.id,
        `Created announcement "${announcement.title}"`,
      );
      return toAnnouncement(draft, viewer, announcement);
    });
  }

  update(auth: AuthContext, id: string, input: AnnouncementInput): Promise<Announcement> {
    return this.ctx.store.mutate((draft) => {
      const viewer = requireViewer(draft, auth, 'announcements.manageDepartment');
      const announcement = findManageable(draft, viewer, id);
      requireUsableAudience(draft, viewer, input);
      const at = timestamp(this.ctx);
      Object.assign(announcement, input, { updatedAt: at });
      recordAudit(
        draft,
        at,
        viewer,
        'announcement.updated',
        id,
        `Updated announcement "${announcement.title}"`,
      );
      return toAnnouncement(draft, viewer, announcement);
    });
  }

  async remove(auth: AuthContext, id: string): Promise<void> {
    await this.ctx.store.mutate((draft) => {
      const viewer = requireViewer(draft, auth, 'announcements.manageDepartment');
      const announcement = findManageable(draft, viewer, id);
      draft.announcements = draft.announcements.filter((item) => item.id !== id);
      recordAudit(
        draft,
        timestamp(this.ctx),
        viewer,
        'announcement.deleted',
        id,
        `Deleted announcement "${announcement.title}"`,
      );
    });
  }
}
