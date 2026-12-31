import type { Settings, UpdateSettingsDTO } from '@app/shared';
import type { Database } from '../repositories/dataStore';
import { requireViewer } from './access';
import { recordAudit } from './auditTrail';
import { companyTimeZone, timestamp, type AuthContext, type ServiceContext } from './context';

export class SettingsService {
  constructor(private readonly ctx: ServiceContext) {}

  get(auth: AuthContext): Settings {
    const db = this.ctx.store.read();
    requireViewer(db, auth, 'settings.manage');
    return this.toSettings(db);
  }

  async update(auth: AuthContext, dto: UpdateSettingsDTO): Promise<Settings> {
    const db = this.ctx.store.read();
    requireViewer(db, auth, 'settings.manage');
    if (db.settings.companyTimeZone === dto.companyTimeZone) return this.toSettings(db);

    return this.ctx.store.mutate((draft) => {
      const actor = requireViewer(draft, auth, 'settings.manage');
      // The same change may have run first; then there is nothing to record.
      if (draft.settings.companyTimeZone !== dto.companyTimeZone) {
        draft.settings.companyTimeZone = dto.companyTimeZone;
        const zone = dto.companyTimeZone ?? `the server default (${this.ctx.defaultTimeZone})`;
        recordAudit(
          draft,
          timestamp(this.ctx),
          actor,
          'settings.updated',
          actor.id,
          `Changed the company time zone to ${zone}`,
        );
      }
      return this.toSettings(draft);
    });
  }

  private toSettings(db: Readonly<Database>): Settings {
    return {
      companyTimeZone: db.settings.companyTimeZone,
      defaultTimeZone: this.ctx.defaultTimeZone,
      effectiveTimeZone: companyTimeZone(db, this.ctx.defaultTimeZone),
    };
  }
}
