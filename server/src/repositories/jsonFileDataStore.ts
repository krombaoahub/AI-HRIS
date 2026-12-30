import { promises as fs } from 'fs';
import path from 'path';
import { ZodError } from 'zod';
import { errorCode, writeFileAtomically } from './atomicFile';
import { FileAvatarStore } from './avatarStore';
import { DatabaseSchema, emptyDatabase, type Database } from './dataStore';
import { MemoryDataStore } from './memoryDataStore';
import { upgrade } from './upgrade';

function parseDatabase(content: string): Database {
  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch {
    // The parser's message may quote file content, so it is not repeated.
    throw new Error('The data file is not valid JSON');
  }
  try {
    return DatabaseSchema.parse(upgrade(json));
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
  private readonly pictureFiles: FileAvatarStore;

  private constructor(
    private readonly filePath: string,
    initial: Database,
  ) {
    // Named after the data file, so two data files in one directory never share pictures.
    const pictures = new FileAvatarStore(`${filePath}.avatars`);
    super(initial, pictures);
    this.pictureFiles = pictures;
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

  /**
   * For the start of the server: deletes picture files left behind by a crash.
   * Does nothing without employees, and a failure is only a warning.
   */
  async removeUnusedAvatars(now: Date = new Date()): Promise<void> {
    const { employees } = this.read();
    if (employees.length === 0) return;
    const used = new Set(employees.flatMap((item) => item.avatarVersion ?? []));
    try {
      await this.pictureFiles.removeUnused(used, now);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      console.warn(`Warning: could not remove unused profile pictures: ${reason}`);
    }
  }

  protected persist(next: Database): Promise<void> {
    return writeFileAtomically(this.filePath, JSON.stringify(next));
  }
}
