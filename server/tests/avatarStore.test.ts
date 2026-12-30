import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyDatabase, type EmployeeRecord } from '../src/repositories/dataStore';
import { JsonFileDataStore } from '../src/repositories/jsonFileDataStore';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0xff, 0xd9]);
const HOUR_MS = 60 * 60 * 1000;

let directory: string;
let file: string;
let pictures: string;

beforeEach(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'hris-avatar-'));
  file = path.join(directory, 'hris.json');
  pictures = `${file}.avatars`;
});

afterEach(async () => {
  await fs.rm(directory, { recursive: true, force: true });
});

function employee(avatarVersion: string | null): EmployeeRecord {
  const at = '2026-12-29T02:00:00.000Z';
  return {
    id: randomUUID(),
    name: 'Ben Tan',
    email: 'ben@example.com',
    username: 'ben',
    passwordHash: 'hash',
    mustChangePassword: false,
    role: 'employee',
    status: 'inactive',
    position: 'Staff',
    departmentId: null,
    managerId: null,
    hireDate: '2024-03-04',
    phone: '',
    avatarVersion,
    createdAt: at,
    updatedAt: at,
  };
}

async function openWith(employees: EmployeeRecord[]): Promise<JsonFileDataStore> {
  await fs.writeFile(file, JSON.stringify({ ...emptyDatabase(), employees }));
  return JsonFileDataStore.open(file);
}

/** A file last modified `age` milliseconds ago. */
async function put(name: string, age: number): Promise<void> {
  await fs.mkdir(pictures, { recursive: true });
  const target = path.join(pictures, name);
  await fs.writeFile(target, JPEG);
  const then = new Date(Date.now() - age);
  await fs.utimes(target, then, then);
}

describe('pictures of the file store', () => {
  it('writes beside the data file and reads after a reopen', async () => {
    const store = await JsonFileDataStore.open(file);
    await expect(fs.stat(pictures)).rejects.toThrow();
    const version = randomUUID();
    await store.avatars.write(version, JPEG);
    expect(await fs.readdir(pictures)).toEqual([`${version}.jpg`]);
    const reopened = await JsonFileDataStore.open(file);
    expect((await reopened.avatars.read(version))?.equals(JPEG)).toBe(true);
    await reopened.avatars.remove(version);
    expect(await fs.readdir(pictures)).toEqual([]);
  });

  it('reads a missing picture as null and can remove it', async () => {
    const store = await JsonFileDataStore.open(file);
    const version = randomUUID();
    expect(await store.avatars.read(version)).toBeNull();
    await expect(store.avatars.remove(version)).resolves.toBeUndefined();
  });

  it('leaves no temporary file behind a failed write', async () => {
    const store = await JsonFileDataStore.open(file);
    const version = randomUUID();
    // A directory in the place of the picture makes the rename fail.
    await fs.mkdir(path.join(pictures, `${version}.jpg`), { recursive: true });
    await expect(store.avatars.write(version, JPEG)).rejects.toThrow();
    expect(await fs.readdir(pictures)).toEqual([`${version}.jpg`]);
  });
});

describe('removeUnusedAvatars', () => {
  it('deletes only old files that no employee uses', async () => {
    const used = randomUUID();
    const unused = randomUUID();
    const recent = randomUUID();
    const store = await openWith([employee(used)]);
    const old = 2 * HOUR_MS;
    const kept = [
      `${used}.jpg`,
      `${recent}.jpg`,
      `${recent}.jpg.tmp`,
      'notes.txt',
      'photo.jpg',
      `${unused}.png`,
      `${unused}.jpg.bak`,
    ];
    for (const name of kept) await put(name, name.startsWith(recent) ? HOUR_MS / 2 : old);
    await put(`${unused}.jpg`, old);
    // A temporary file is never in use, even under a used version.
    await put(`${used}.jpg.tmp`, old);

    await store.removeUnusedAvatars();
    expect((await fs.readdir(pictures)).sort()).toEqual([...kept].sort());
  });

  it('deletes an old temporary file of a version nobody uses', async () => {
    const store = await openWith([employee(null)]);
    const stale = `${randomUUID()}.jpg.tmp`;
    await put(stale, 2 * HOUR_MS);
    await store.removeUnusedAvatars();
    expect(await fs.readdir(pictures)).toEqual([]);
  });

  it('judges the age against the given time', async () => {
    const store = await openWith([employee(null)]);
    await put(`${randomUUID()}.jpg`, 0);
    await store.removeUnusedAvatars(new Date(Date.now() + 2 * HOUR_MS));
    expect(await fs.readdir(pictures)).toEqual([]);
  });

  it('keeps every file when there are no employees', async () => {
    const store = await openWith([]);
    const name = `${randomUUID()}.jpg`;
    await put(name, 2 * HOUR_MS);
    await store.removeUnusedAvatars();
    expect(await fs.readdir(pictures)).toEqual([name]);
  });

  it('accepts a missing directory', async () => {
    const store = await openWith([employee(null)]);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await expect(store.removeUnusedAvatars()).resolves.toBeUndefined();
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('only warns when it fails', async () => {
    const store = await openWith([employee(null)]);
    // A file where the directory should be cannot be listed.
    await fs.writeFile(pictures, 'not a directory');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await expect(store.removeUnusedAvatars()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});
