import {
  isInsideWorkLocation,
  MAX_POSITION_ACCURACY_METERS,
  type GeoPosition,
  type WorkLocation,
  type WorkLocationInput,
} from '@app/shared';
import { randomUUID } from 'crypto';
import type { Database, WorkLocationRecord } from '../repositories/dataStore';
import { AppError } from '../utils/appError';
import { compareIgnoringCase, compareText } from '../utils/sort';
import { requireViewer } from './access';
import { recordAudit } from './auditTrail';
import { timestamp, type AuthContext, type ServiceContext } from './context';
import { toWorkLocation } from './mappers';

/** In the order of the input schema, which is the order of the audit summary. */
const FIELDS = ['name', 'latitude', 'longitude', 'radiusMeters'] as const;

/**
 * The check of time in and time out. Call after the state checks, inside the same `mutate`.
 * The position is used here only: never store, log or return it.
 */
export function requireWorkLocation(db: Readonly<Database>, position?: GeoPosition): void {
  if (db.workLocations.length === 0) return;
  if (!position) throw new AppError('LOCATION_REQUIRED');
  if (position.accuracyMeters > MAX_POSITION_ACCURACY_METERS) {
    throw new AppError('LOCATION_INACCURATE');
  }
  if (!isInsideWorkLocation(position, db.workLocations)) {
    throw new AppError('OUTSIDE_WORK_LOCATION');
  }
}

function findWorkLocation(db: Readonly<Database>, id: string): WorkLocationRecord {
  const location = db.workLocations.find((item) => item.id === id);
  if (!location) throw new AppError('WORK_LOCATION_NOT_FOUND');
  return location;
}

function requireFreeName(db: Readonly<Database>, name: string, ownId?: string): void {
  const taken = db.workLocations.some(
    (item) => item.id !== ownId && item.name.toLowerCase() === name.toLowerCase(),
  );
  if (taken) throw new AppError('WORK_LOCATION_NAME_TAKEN');
}

function changedFields(location: WorkLocationRecord, input: WorkLocationInput): string[] {
  return FIELDS.filter((field) => location[field] !== input[field]);
}

export class WorkLocationService {
  constructor(private readonly ctx: ServiceContext) {}

  list(auth: AuthContext): WorkLocation[] {
    const db = this.ctx.store.read();
    requireViewer(db, auth, 'locations.manage');
    return [...db.workLocations]
      .sort((a, b) => compareIgnoringCase(a.name, b.name) || compareText(a.id, b.id))
      .map(toWorkLocation);
  }

  create(auth: AuthContext, input: WorkLocationInput): Promise<WorkLocation> {
    return this.ctx.store.mutate((draft) => {
      const actor = requireViewer(draft, auth, 'locations.manage');
      requireFreeName(draft, input.name);
      const location: WorkLocationRecord = {
        id: randomUUID(),
        name: input.name,
        latitude: input.latitude,
        longitude: input.longitude,
        radiusMeters: input.radiusMeters,
      };
      draft.workLocations.push(location);
      recordAudit(
        draft,
        timestamp(this.ctx),
        actor,
        'workLocation.created',
        location.id,
        `Added work location ${location.name}`,
      );
      return toWorkLocation(location);
    });
  }

  async update(auth: AuthContext, id: string, input: WorkLocationInput): Promise<WorkLocation> {
    const db = this.ctx.store.read();
    requireViewer(db, auth, 'locations.manage');
    const current = findWorkLocation(db, id);
    if (changedFields(current, input).length === 0) return toWorkLocation(current);

    return this.ctx.store.mutate((draft) => {
      const actor = requireViewer(draft, auth, 'locations.manage');
      const location = findWorkLocation(draft, id);
      requireFreeName(draft, input.name, id);
      const changed = changedFields(location, input);
      // A request queued ahead of this one may have saved the same values.
      if (changed.length === 0) return toWorkLocation(location);
      Object.assign(location, input);
      recordAudit(
        draft,
        timestamp(this.ctx),
        actor,
        'workLocation.updated',
        id,
        `Updated work location ${location.name}: ${changed.join(', ')}`,
      );
      return toWorkLocation(location);
    });
  }

  async remove(auth: AuthContext, id: string): Promise<void> {
    await this.ctx.store.mutate((draft) => {
      const actor = requireViewer(draft, auth, 'locations.manage');
      const location = findWorkLocation(draft, id);
      draft.workLocations = draft.workLocations.filter((item) => item.id !== id);
      recordAudit(
        draft,
        timestamp(this.ctx),
        actor,
        'workLocation.deleted',
        id,
        `Deleted work location ${location.name}`,
      );
    });
  }
}
