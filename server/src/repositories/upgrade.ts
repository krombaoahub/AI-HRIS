/* Upgrade of data files written by older versions. Nothing here touches the file. */
import { USERNAME_MAX_LENGTH, USERNAME_MIN_LENGTH } from '@app/shared';
import {
  DatabaseV1Schema,
  DatabaseV2Schema,
  type Database,
  type DatabaseV1,
  type DatabaseV2,
} from './dataStore';

function versionOf(json: unknown): unknown {
  if (typeof json !== 'object' || json === null || !('version' in json)) return undefined;
  return (json as { version: unknown }).version;
}

function baseUsername(email: string): string {
  const local = email
    .split('@')[0]
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[._-]+/, '');
  const padded = local.length < USERNAME_MIN_LENGTH ? `user${local}` : local;
  return padded.slice(0, USERNAME_MAX_LENGTH);
}

function freeUsername(email: string, taken: Set<string>): string {
  const base = baseUsername(email);
  let username = base;
  for (let number = 2; taken.has(username); number += 1) {
    const suffix = String(number);
    username = `${base.slice(0, USERNAME_MAX_LENGTH - suffix.length)}${suffix}`;
  }
  return username;
}

/** Usernames follow the order of the file, so every start derives the same ones. */
function addUsernames(old: DatabaseV1): DatabaseV2 {
  const taken = new Set<string>();
  const employees = old.employees.map((employee) => {
    const username = freeUsername(employee.email, taken);
    taken.add(username);
    return { ...employee, username };
  });
  return { ...old, version: 2, employees };
}

function addAvatarVersions(old: DatabaseV2): Database {
  const employees = old.employees.map((employee) => ({ ...employee, avatarVersion: null }));
  return { ...old, version: 3, employees };
}

/**
 * Brings an older file to the current format, one version at a time; anything
 * else is returned as it is. Throws the `ZodError` of an invalid old file. The
 * result is still to be validated.
 */
export function upgrade(json: unknown): unknown {
  let current = json;
  if (versionOf(current) === 1) current = addUsernames(DatabaseV1Schema.parse(current));
  if (versionOf(current) === 2) current = addAvatarVersions(DatabaseV2Schema.parse(current));
  return current;
}
