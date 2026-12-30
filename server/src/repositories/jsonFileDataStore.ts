import { promises as fs } from 'fs';
import path from 'path';
import { ZodError } from 'zod';
import { DatabaseSchema, emptyDatabase, type Database } from './dataStore';
import { MemoryDataStore } from './memoryDataStore';
import { isVersion1, upgradeVersion1 } from './upgrade';

const RENAME_RETRIES = 5;
const RETRY_STEP_MS = 20;
const TRANSIENT_CODES = ['EPERM', 'EACCES', 'EBUSY'];

function errorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined;
  const { code } = error as { code: unknown };
  return typeof code === 'string' ? code : undefined;
}

async function renameWithRetry(from: string, to: string): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await fs.rename(from, to);
      return;
    } catch (error) {
      const code = errorCode(error);
      if (attempt > RENAME_RETRIES || code === undefined || !TRANSIENT_CODES.includes(code)) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, RETRY_STEP_MS * attempt));
    }
  }
}

function parseDatabase(content: string): Database {
  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch {
    // The parser's message may quote file content, so it is not repeated.
    throw new Error('The data file is not valid JSON');
  }
  try {
    return DatabaseSchema.parse(isVersion1(json) ? upgradeVersion1(json) : json);
  } catch (error) {
    if (!(error instanceof ZodError)) throw error;
    const problems = error.issues
      .slice(0, 5)
      .map((issue) => `${issue.path.join('.')}: ${issue.code}`)
      .join('; ');
    throw new Error(`The data file does not match the expected format (${problems})`);
  }
}

/** One JSON file. Only one server process may use it. */
export class JsonFileDataStore extends MemoryDataStore {
  private constructor(
    private readonly filePath: string,
    initial: Database,
  ) {
    super(initial);
  }

  /** Rejects, leaving the file untouched, when it is unreadable or invalid. */
  static async open(filePath: string): Promise<JsonFileDataStore> {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    let content: string;
    try {
      content = await fs.readFile(filePath, 'utf8');
    } catch (error) {
      if (errorCode(error) !== 'ENOENT') throw error;
      return new JsonFileDataStore(filePath, emptyDatabase());
    }
    return new JsonFileDataStore(filePath, parseDatabase(content));
  }

  protected async persist(next: Database): Promise<void> {
    const temporary = `${this.filePath}.tmp`;
    const handle = await fs.open(temporary, 'w', 0o600);
    try {
      await handle.writeFile(JSON.stringify(next), 'utf8');
      await handle.sync();
    } finally {
      await handle.close();
    }
    await renameWithRetry(temporary, this.filePath);
  }
}
