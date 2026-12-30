/*
 * Profile pictures, one file per version (docs/ARCHITECTURE.md section 3).
 * A version is always one the server made itself, never text from a request.
 */
import { promises as fs } from 'fs';
import path from 'path';
import { errorCode, writeFileAtomically } from './atomicFile';

export interface AvatarStore {
  /** Null when there is no such picture. */
  read(version: string): Promise<Buffer | null>;
  /** Complete and flushed, or rejects. */
  write(version: string, jpeg: Buffer): Promise<void>;
  /** A missing picture is not an error. */
  remove(version: string): Promise<void>;
}

export class MemoryAvatarStore implements AvatarStore {
  private readonly pictures = new Map<string, Buffer>();

  async read(version: string): Promise<Buffer | null> {
    return this.pictures.get(version) ?? null;
  }

  async write(version: string, jpeg: Buffer): Promise<void> {
    this.pictures.set(version, jpeg);
  }

  async remove(version: string): Promise<void> {
    this.pictures.delete(version);
  }
}

/** Only these names are ever cleaned up: `<uuid>.jpg` and `<uuid>.jpg.tmp`. */
const PICTURE_FILE = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jpg(\.tmp)?$/;
/** Younger files may be uploads still in progress. */
const UNUSED_AGE_MS = 60 * 60 * 1000;

async function removeIfPresent(filePath: string): Promise<void> {
  try {
    await fs.unlink(filePath);
  } catch (error) {
    if (errorCode(error) !== 'ENOENT') throw error;
  }
}

export class FileAvatarStore implements AvatarStore {
  constructor(private readonly directory: string) {}

  async read(version: string): Promise<Buffer | null> {
    try {
      return await fs.readFile(this.fileOf(version));
    } catch (error) {
      if (errorCode(error) !== 'ENOENT') throw error;
      return null;
    }
  }

  async write(version: string, jpeg: Buffer): Promise<void> {
    await fs.mkdir(this.directory, { recursive: true });
    const file = this.fileOf(version);
    try {
      await writeFileAtomically(file, jpeg);
    } catch (error) {
      // The write error matters more than a failure to tidy up after it.
      await removeIfPresent(`${file}.tmp`).catch(() => undefined);
      throw error;
    }
  }

  remove(version: string): Promise<void> {
    return removeIfPresent(this.fileOf(version));
  }

  /** Deletes old picture files that no version in `used` names. A missing directory is fine. */
  async removeUnused(used: ReadonlySet<string>, now: Date): Promise<void> {
    let names: string[];
    try {
      names = await fs.readdir(this.directory);
    } catch (error) {
      if (errorCode(error) !== 'ENOENT') throw error;
      return;
    }
    for (const name of names) {
      const match = PICTURE_FILE.exec(name);
      if (!match) continue;
      const [, version, temporary] = match;
      if (!temporary && used.has(version)) continue;
      const file = path.join(this.directory, name);
      const { mtimeMs } = await fs.stat(file);
      if (now.getTime() - mtimeMs > UNUSED_AGE_MS) await removeIfPresent(file);
    }
  }

  private fileOf(version: string): string {
    return path.join(this.directory, `${version}.jpg`);
  }
}
