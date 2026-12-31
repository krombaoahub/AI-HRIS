import { dateInTimeZone } from '@app/shared';
import { randomUUID } from 'crypto';
import type { BootstrapAdmin } from '../config';
import type { Database, DataStore } from '../repositories/dataStore';
import { hashPassword } from '../utils/password';
import { companyTimeZone } from './context';

interface BootstrapOptions {
  admin: BootstrapAdmin | undefined;
  defaultTimeZone: string;
  now?: () => Date;
  scryptCost?: number;
}

export type BootstrapResult = 'created' | 'exists' | 'missing';

function hasActiveAdmin(db: Readonly<Database>): boolean {
  return db.employees.some((item) => item.role === 'admin' && item.status === 'active');
}

/** Creates the first admin. Writes no audit entry. */
export async function bootstrapAdmin(
  store: DataStore,
  { admin, defaultTimeZone, now = () => new Date(), scryptCost }: BootstrapOptions,
): Promise<BootstrapResult> {
  if (hasActiveAdmin(store.read())) return 'exists';
  if (!admin) return 'missing';
  const passwordHash = await hashPassword(admin.password, scryptCost);
  await store.mutate((draft) => {
    if (draft.employees.some((item) => item.email === admin.email)) {
      throw new Error('BOOTSTRAP_ADMIN_EMAIL is already used by another account');
    }
    if (draft.employees.some((item) => item.username === admin.username)) {
      throw new Error('BOOTSTRAP_ADMIN_USERNAME is already used by another account');
    }
    const at = now().toISOString();
    draft.employees.push({
      id: randomUUID(),
      name: admin.name,
      email: admin.email,
      username: admin.username,
      passwordHash,
      mustChangePassword: true,
      role: 'admin',
      status: 'active',
      position: 'Administrator',
      departmentId: null,
      managerId: null,
      hireDate: dateInTimeZone(now(), companyTimeZone(draft, defaultTimeZone)),
      phone: '',
      avatarVersion: null,
      createdAt: at,
      updatedAt: at,
    });
  });
  return 'created';
}
