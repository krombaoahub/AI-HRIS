/* The one way files are written: temporary file, flush, close, rename. */
import { promises as fs } from 'fs';

const RENAME_RETRIES = 5;
const RETRY_STEP_MS = 20;
const TRANSIENT_CODES = ['EPERM', 'EACCES', 'EBUSY'];

export function errorCode(error: unknown): string | undefined {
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

/** Writes `<filePath>.tmp` first, so the file itself is never half written. */
export async function writeFileAtomically(
  filePath: string,
  content: string | Buffer,
): Promise<void> {
  const temporary = `${filePath}.tmp`;
  const handle = await fs.open(temporary, 'w', 0o600);
  try {
    await handle.writeFile(content);
    await handle.sync();
  } finally {
    await handle.close();
  }
  await renameWithRetry(temporary, filePath);
}
