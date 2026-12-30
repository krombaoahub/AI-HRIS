/*
 * A fresh in-memory application per call. `now` is Tuesday 2026-12-29, 10:00 in Manila.
 * Everyone has the password PASSWORD and a ready session, so tests rarely log in.
 */
import { countLeaveDays, type ErrorDetail, type Role } from '@app/shared';
import { createHash, randomBytes, randomUUID } from 'crypto';
import type { Express } from 'express';
import request from 'supertest';
import { createApp, type AppDependencies } from '../../src/app';
import {
  emptyDatabase,
  type AnnouncementRecord,
  type AttendanceRecord,
  type EmployeeRecord,
  type LeaveRequestRecord,
} from '../../src/repositories/dataStore';
import { MemoryDataStore } from '../../src/repositories/memoryDataStore';
import { hashPassword } from '../../src/utils/password';

export const PASSWORD = 'Sup3r-Secret-Pw!';
export const COST = 1024;
export const START = '2026-12-29T02:00:00.000Z';
export const API = '/api/v1';
export const UNKNOWN_ID = '550e8400-e29b-41d4-a716-446655449999';

let cachedHash: Promise<string> | undefined;

export const ENGINEERING = '550e8400-e29b-41d4-a716-446655440010';
export const SALES = '550e8400-e29b-41d4-a716-446655440011';

function uuid(number: number): string {
  return `550e8400-e29b-41d4-a716-${String(number).padStart(12, '0')}`;
}

export const IDS = {
  admin: uuid(1),
  hr: uuid(2),
  manager: uuid(3),
  employee: uuid(4),
  /** Engineering colleague, reports to manager. */
  ben: uuid(5),
  /**
   * Sales, but reports to the Engineering manager. This breaks the automatic manager, as an
   * older or hand-edited file could: it is inserted directly, and visibility reads only the
   * stored `managerId`. A PATCH of this person, or a change of the Sales managers, can move
   * them to Sofia, so tests of the rule itself create their own people through the API.
   */
  priya: uuid(6),
  /** Sales manager. */
  sofia: uuid(7),
  /** Sales, reports to sofia. */
  sam: uuid(8),
  /**
   * Engineering, reports to sofia: a colleague of manager who is not a report. Like priya,
   * this breaks the automatic manager on purpose, and a PATCH can move them to Marco.
   */
  colin: uuid(9),
};

export type Who = keyof typeof IDS;

const PEOPLE: [Who, string, Role, string | null, Who | null][] = [
  ['admin', 'Ada Santos', 'admin', null, null],
  ['hr', 'Hana Reyes', 'hr', null, 'admin'],
  ['manager', 'Marco Cruz', 'manager', ENGINEERING, 'admin'],
  ['employee', 'Elena Garcia', 'employee', ENGINEERING, 'manager'],
  ['ben', 'Ben Tan', 'employee', ENGINEERING, 'manager'],
  ['priya', 'Priya Shah', 'employee', SALES, 'manager'],
  ['sofia', 'Sofia Lim', 'manager', SALES, 'admin'],
  ['sam', 'Sam Ortiz', 'employee', SALES, 'sofia'],
  ['colin', 'Colin Reed', 'employee', ENGINEERING, 'sofia'],
];

export interface Reply {
  status: number;
  body: {
    status?: number;
    code?: string;
    message?: string;
    details?: ErrorDetail[];
    total?: number;
    data?: unknown;
  };
  text: string;
  headers: { [name: string]: string | undefined };
}

export function data<T>(reply: Reply): T {
  return reply.body.data as T;
}

export async function createWorld(overrides: Partial<AppDependencies> = {}) {
  cachedHash = cachedHash ?? hashPassword(PASSWORD, COST);
  const passwordHash = await cachedHash;
  const clock = { now: new Date(START) };
  const database = emptyDatabase();
  const tokens = {} as Record<Who, string>;

  database.departments = [
    { id: ENGINEERING, name: 'Engineering', positions: ['Analyst', 'Staff'] },
    { id: SALES, name: 'Sales', positions: ['Analyst', 'Staff'] },
  ];

  const addSession = (employeeId: string, expiresAt = '2027-06-01T00:00:00.000Z'): string => {
    const token = randomBytes(32).toString('hex');
    database.sessions.push({
      tokenHash: createHash('sha256').update(token).digest('hex'),
      employeeId,
      createdAt: START,
      expiresAt,
    });
    return token;
  };

  database.employees = PEOPLE.map(([who, name, role, departmentId, manager], index) => {
    const record: EmployeeRecord = {
      id: IDS[who],
      name,
      email: `${who}@example.com`,
      username: who,
      passwordHash,
      mustChangePassword: false,
      role,
      status: 'active',
      position: 'Staff',
      departmentId,
      managerId: manager ? IDS[manager] : null,
      hireDate: '2024-03-04',
      phone: `+63 900 111 000${index}`,
      avatarVersion: null,
      createdAt: START,
      updatedAt: START,
    };
    tokens[who] = addSession(record.id);
    return record;
  });

  const store = new MemoryDataStore(database);
  const app: Express = createApp({
    store,
    companyTimeZone: 'Asia/Manila',
    now: () => clock.now,
    scryptCost: COST,
    ...overrides,
  });

  type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

  /** A request as `who` (null for signed out). POST, PUT and PATCH send JSON, at least {}. */
  async function call(
    who: Who | { token: string } | null,
    method: Method,
    url: string,
    body?: unknown,
  ): Promise<Reply> {
    let pending = request(app)[method](url.startsWith('/api') ? url : `${API}${url}`);
    if (who !== null) {
      const token = typeof who === 'string' ? tokens[who] : who.token;
      pending = pending.set('Cookie', `hris_session=${token}`);
    }
    if (method === 'post' || method === 'put' || method === 'patch') {
      pending = pending
        .set('Content-Type', 'application/json')
        .send(JSON.stringify(body === undefined ? {} : body));
    }
    return pending;
  }

  /** Inserts a leave request directly, without the filing rules. */
  async function addLeave(
    who: Who,
    startDate: string,
    values: Partial<LeaveRequestRecord> = {},
  ): Promise<string> {
    const endDate = values.endDate ?? startDate;
    const dayPart = values.dayPart ?? 'full';
    const record: LeaveRequestRecord = {
      id: randomUUID(),
      employeeId: IDS[who],
      type: 'vacation',
      startDate,
      endDate,
      dayPart,
      days: countLeaveDays({ startDate, endDate, dayPart }, new Set()),
      reason: `reason-of-${who}-${startDate}`,
      status: 'pending',
      decidedById: null,
      decidedAt: null,
      decisionNote: '',
      createdAt: START,
      updatedAt: START,
      ...values,
    };
    await store.mutate((draft) => void draft.leaveRequests.push(record));
    return record.id;
  }

  async function addAnnouncement(
    author: Who,
    title: string,
    values: Partial<AnnouncementRecord> = {},
  ): Promise<string> {
    const record: AnnouncementRecord = {
      id: randomUUID(),
      title,
      body: `body of ${title}`,
      audience: { type: 'everyone' },
      startDate: null,
      endDate: null,
      authorId: IDS[author],
      createdAt: START,
      updatedAt: START,
      ...values,
    };
    await store.mutate((draft) => void draft.announcements.push(record));
    return record.id;
  }

  async function addAttendance(
    who: Who,
    timeIn: string,
    timeOut: string | null,
    workDate = timeIn.slice(0, 10),
  ): Promise<string> {
    const record: AttendanceRecord = {
      id: randomUUID(),
      employeeId: IDS[who],
      workDate,
      timeIn,
      timeOut,
      correction: null,
    };
    await store.mutate((draft) => void draft.attendance.push(record));
    return record.id;
  }

  return { app, store, clock, tokens, call, addSession, addLeave, addAnnouncement, addAttendance };
}

export type World = Awaited<ReturnType<typeof createWorld>>;
