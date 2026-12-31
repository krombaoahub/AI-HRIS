import { isValidTimeZone } from '@app/shared';
import { createApp } from './app';
import { loadConfig } from './config';
import { JsonFileDataStore } from './repositories/jsonFileDataStore';
import { bootstrapAdmin } from './services/bootstrapService';

const SHUTDOWN_TIMEOUT_MS = 10_000;

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

async function main(): Promise<void> {
  const config = loadConfig(process.env);
  if (process.env.NODE_ENV === 'production' && !config.cookieSecure) {
    console.warn('Warning: COOKIE_SECURE is false. Set it to true behind HTTPS.');
  }

  const store = await JsonFileDataStore.open(config.dataFile).catch((error: unknown) =>
    fail(`Could not open the data file ${config.dataFile}: ${reason(error)}`),
  );
  await store.removeUnusedAvatars();
  const chosenZone = store.read().settings.companyTimeZone;
  if (chosenZone !== null && !isValidTimeZone(chosenZone)) {
    console.warn(
      `Warning: this server does not know the company time zone "${chosenZone}" set in Settings. Using ${config.defaultTimeZone} instead.`,
    );
  }
  const admin = config.bootstrapAdmin;
  const result = await bootstrapAdmin(store, {
    admin,
    defaultTimeZone: config.defaultTimeZone,
  });
  if (result === 'created' && admin) {
    console.log(`Created the first admin: ${admin.email} (username ${admin.username})`);
  }
  if (result === 'missing') {
    console.warn(
      'Warning: there is no active admin. Set BOOTSTRAP_ADMIN_NAME, BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD, or run the seed.',
    );
  }

  const app = createApp({
    store,
    defaultTimeZone: config.defaultTimeZone,
    sessionTtlMs: config.sessionTtlMs,
    cookieSecure: config.cookieSecure,
    logRequest: (line) => console.log(line),
  });
  const server = app.listen(config.port, config.host, () => {
    console.log(`HRIS API listening on http://${config.host}:${config.port}`);
  });
  server.on('error', (error) => fail(`Could not listen: ${error.message}`));

  const shutdown = (): void => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), SHUTDOWN_TIMEOUT_MS).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((error: unknown) => fail(reason(error)));
