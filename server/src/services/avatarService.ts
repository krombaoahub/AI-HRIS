import type { CurrentUser, UpdateAvatarDTO } from '@app/shared';
import { randomUUID } from 'crypto';
import type { Database, EmployeeRecord } from '../repositories/dataStore';
import { AppError } from '../utils/appError';
import { findVisibleEmployee, requireViewer } from './access';
import { recordAudit } from './auditTrail';
import {
  companyTimeZone,
  timestamp,
  today,
  type AuthContext,
  type ServiceContext,
} from './context';
import { toCurrentUser } from './mappers';

/** By the bytes alone: start of image, and an end marker so that it is not cut off. */
function isJpeg(bytes: Buffer): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff &&
    bytes[bytes.length - 2] === 0xff &&
    bytes[bytes.length - 1] === 0xd9
  );
}

export class AvatarService {
  constructor(private readonly ctx: ServiceContext) {}

  /** The picture of someone the viewer may see, only under its current version. */
  async picture(auth: AuthContext, id: string, version: string): Promise<Buffer> {
    const db = this.ctx.store.read();
    const viewer = requireViewer(db, auth);
    const employee = findVisibleEmployee(db, viewer, id);
    const jpeg =
      employee.avatarVersion === version ? await this.ctx.store.avatars.read(version) : null;
    if (!jpeg) throw new AppError('AVATAR_NOT_FOUND');
    return jpeg;
  }

  async upload(auth: AuthContext, dto: UpdateAvatarDTO): Promise<CurrentUser> {
    const jpeg = Buffer.from(dto.image, 'base64');
    if (!isJpeg(jpeg)) throw new AppError('INVALID_IMAGE');
    const version = randomUUID();
    // Written before the record names it, so the data never points at a partial picture.
    await this.ctx.store.avatars.write(version, jpeg);

    let saved: { previous: string | null; user: CurrentUser };
    try {
      saved = await this.ctx.store.mutate((draft) => {
        const viewer = requireViewer(draft, auth);
        const previous = viewer.avatarVersion;
        this.setVersion(draft, viewer, version, 'profile picture');
        return { previous, user: this.currentUser(draft, viewer) };
      });
    } catch (error) {
      await this.discard(version);
      throw error;
    }
    if (saved.previous !== null) await this.discard(saved.previous);
    return saved.user;
  }

  async remove(auth: AuthContext): Promise<CurrentUser> {
    const db = this.ctx.store.read();
    const current = requireViewer(db, auth);
    if (current.avatarVersion === null) return this.currentUser(db, current);

    const { previous, user } = await this.ctx.store.mutate((draft) => {
      const viewer = requireViewer(draft, auth);
      const old = viewer.avatarVersion;
      // Another removal may have run first; then there is nothing to record.
      if (old !== null) this.setVersion(draft, viewer, null, 'profile picture removed');
      return { previous: old, user: this.currentUser(draft, viewer) };
    });
    if (previous !== null) await this.discard(previous);
    return user;
  }

  private setVersion(
    draft: Database,
    viewer: EmployeeRecord,
    version: string | null,
    change: string,
  ): void {
    viewer.avatarVersion = version;
    viewer.updatedAt = timestamp(this.ctx);
    recordAudit(
      draft,
      viewer.updatedAt,
      viewer,
      'employee.updated',
      viewer.id,
      `Updated ${viewer.name}: ${change}`,
    );
  }

  private currentUser(db: Readonly<Database>, viewer: EmployeeRecord): CurrentUser {
    const zone = companyTimeZone(db, this.ctx.defaultTimeZone);
    return toCurrentUser(db, viewer, zone, today(this.ctx, db));
  }

  /** A picture no record names. Failing to delete it must not change the response. */
  private async discard(version: string): Promise<void> {
    try {
      await this.ctx.store.avatars.remove(version);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      console.error(`Could not remove an old profile picture: ${reason}`);
    }
  }
}
