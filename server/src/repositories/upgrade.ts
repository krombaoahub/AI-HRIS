/* Upgrade of data files written by older versions. Nothing here touches the file. */
import { USERNAME_MAX_LENGTH, USERNAME_MIN_LENGTH } from '@app/shared';
import { DatabaseV1Schema, type Database, type DatabaseV1 } from './dataStore';

export function isVersion1(json: unknown): boolean {
  return (
    typeof json === 'object' &&
    json !== null &&
    'version' in json &&
    (json as { version: unknown }).version === 1
  );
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
function addUsernames(old: DatabaseV1): Database {
  const taken = new Set<string>();
  const employees = old.employees.map((employee) => {
    const username = freeUsername(employee.email, taken);
    taken.add(username);
    return { ...employee, username };
  });
  return { ...old, version: 2, employees };
}

/** Throws the `ZodError` of an invalid version 1 file. The result is still to be validated. */
export function upgradeVersion1(json: unknown): Database {
  return addUsernames(DatabaseV1Schema.parse(json));
}
