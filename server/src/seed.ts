import { loadConfig } from './config';
import { JsonFileDataStore } from './repositories/jsonFileDataStore';
import { SEED_EMAILS } from './services/seedData';
import { DEMO_PASSWORD, seedDatabase } from './services/seedService';

async function main(): Promise<void> {
  const config = loadConfig(process.env);
  const store = await JsonFileDataStore.open(config.dataFile);
  await seedDatabase(store, {
    companyTimeZone: config.companyTimeZone,
    nodeEnv: process.env.NODE_ENV,
    force: process.argv.includes('--force'),
  });
  console.log(`Seeded demo data into ${config.dataFile}`);
  console.log(`Password for every demo account: ${DEMO_PASSWORD}`);
  SEED_EMAILS.forEach((email) => console.log(`  ${email}`));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
