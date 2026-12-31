/* Upgrade of data files written by older versions. Nothing here touches the file. */
import { USERNAME_MAX_LENGTH, USERNAME_MIN_LENGTH } from '@app/shared';
import { followDepartmentManagers } from '../utils/reporting';
import { compareIgnoringCase } from '../utils/sort';
import {
  DatabaseV1Schema,
  DatabaseV2Schema,
  DatabaseV3Schema,
  DatabaseV4Schema,
  DatabaseV5Schema,
  type Database,
  type DatabaseV1,
  type DatabaseV2,
  type DatabaseV3,
  type DatabaseV4,
  type DatabaseV5,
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

function addAvatarVersions(old: DatabaseV2): DatabaseV3 {
  const employees = old.employees.map((employee) => ({ ...employee, avatarVersion: null }));
  return { ...old, version: 3, employees };
}

/**
 * Each department gets the positions its people hold, the first spelling in the file
 * winning, and then the automatic manager is applied. `updatedAt` and the audit log
 * stay as they are.
 */
function addPositions(old: DatabaseV3): DatabaseV4 {
  const employees = old.employees.map((employee) => ({ ...employee }));
  const departments = old.departments.map((department) => {
    const spellings = new Map<string, string>();
    for (const employee of employees) {
      if (employee.departmentId !== department.id || employee.position === '') continue;
      const key = employee.position.toLowerCase();
      const first = spellings.get(key);
      if (first === undefined) spellings.set(key, employee.position);
      else employee.position = first;
    }
    return { ...department, positions: [...spellings.values()].sort(compareIgnoringCase) };
  });
  followDepartmentManagers(employees);
  return { ...old, version: 4, departments, employees };
}

/** No zone is chosen, so the server default applies as before. */
function addSettings(old: DatabaseV4): DatabaseV5 {
  return { ...old, version: 5, settings: { companyTimeZone: null } };
}

/** Without a work location nothing is checked, as before. */
function addWorkLocations(old: DatabaseV5): Database {
  return { ...old, version: 6, workLocations: [] };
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
  if (versionOf(current) === 3) current = addPositions(DatabaseV3Schema.parse(current));
  if (versionOf(current) === 4) current = addSettings(DatabaseV4Schema.parse(current));
  if (versionOf(current) === 5) current = addWorkLocations(DatabaseV5Schema.parse(current));
  return current;
}
