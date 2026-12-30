import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { JsonFileDataStore } from '../src/repositories/jsonFileDataStore';

let directory: string;
let file: string;

beforeEach(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'hris-store-'));
  file = path.join(directory, 'nested', 'hris.json');
});

afterEach(async () => {
  await fs.rm(directory, { recursive: true, force: true });
});

const add = (store: JsonFileDataStore, id: string) =>
  store.mutate((draft) => void draft.departments.push({ id, name: id }));

describe('JsonFileDataStore', () => {
  it('writes on the first change and keeps data across a reopen', async () => {
    const store = await JsonFileDataStore.open(file);
    await expect(fs.stat(file)).rejects.toThrow();
    await add(store, 'one');
    const reopened = await JsonFileDataStore.open(file);
    expect(reopened.read().departments).toEqual([{ id: 'one', name: 'one' }]);
  });

  it('serializes fifty parallel changes', async () => {
    const store = await JsonFileDataStore.open(file);
    await Promise.all(Array.from({ length: 50 }, (_, index) => add(store, `d${index}`)));
    expect((await JsonFileDataStore.open(file)).read().departments).toHaveLength(50);
  });

  it('changes nothing when a change throws, and carries on', async () => {
    const store = await JsonFileDataStore.open(file);
    await add(store, 'one');
    const before = await fs.readFile(file, 'utf8');
    await expect(
      store.mutate((draft) => {
        draft.departments = [];
        throw new Error('stop');
      }),
    ).rejects.toThrow('stop');
    expect(store.read().departments).toHaveLength(1);
    expect(await fs.readFile(file, 'utf8')).toBe(before);
    await add(store, 'two');
    expect(store.read().departments).toHaveLength(2);
  });

  it('keeps memory unchanged when writing fails', async () => {
    const store = await JsonFileDataStore.open(file);
    await add(store, 'one');
    // A directory where the temporary file goes makes the write fail.
    await fs.mkdir(`${file}.tmp`);
    await expect(add(store, 'two')).rejects.toThrow();
    expect(store.read().departments).toHaveLength(1);
  });

  it.each(['{ not json secret-content', '{"version":2}'])(
    'rejects an invalid file and leaves it untouched: %s',
    async (content) => {
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, content);
      const error: Error = await JsonFileDataStore.open(file).then(
        () => new Error('opened'),
        (reason: Error) => reason,
      );
      expect(error.message).toMatch(/data file/);
      expect(error.message).not.toContain('secret-content');
      expect(await fs.readFile(file, 'utf8')).toBe(content);
    },
  );
});
