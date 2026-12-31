import { dateInTimeZone } from '@app/shared';
import type { Database, DataStore } from '../repositories/dataStore';
import { hashPassword } from '../utils/password';
import { buildSeedDatabase } from './seedData';

/** Public, for demo data only; seeding refuses to run in production. */
export const DEMO_PASSWORD = 'DemoPass123!';

interface SeedOptions {
  defaultTimeZone: string;
  nodeEnv: string | undefined;
  force: boolean;
  now?: () => Date;
  scryptCost?: number;
}

export async function seedDatabase(store: DataStore, options: SeedOptions): Promise<void> {
  if (options.nodeEnv === 'production') {
    throw new Error('Demo data cannot be seeded when NODE_ENV is production');
  }
  const refuseIfUsed = (db: Readonly<Database>): void => {
    if (db.employees.length > 0 && !options.force) {
      throw new Error(
        'The data file already has employees. Run "npm run seed -- --force" to replace everything',
      );
    }
  };
  refuseIfUsed(store.read());

  const now = (options.now ?? (() => new Date()))();
  const data = buildSeedDatabase(
    now,
    // The seed resets the settings, so the default is the zone in use afterwards.
    dateInTimeZone(now, options.defaultTimeZone),
    options.defaultTimeZone,
    await hashPassword(DEMO_PASSWORD, options.scryptCost),
  );
  const replaced = await store.mutate((draft) => {
    refuseIfUsed(draft);
    const versions = draft.employees.flatMap((item) => item.avatarVersion ?? []);
    Object.assign(draft, data);
    return versions;
  });
  for (const version of replaced) {
    try {
      await store.avatars.remove(version);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      console.error(`Could not remove an old profile picture: ${reason}`);
    }
  }
}
