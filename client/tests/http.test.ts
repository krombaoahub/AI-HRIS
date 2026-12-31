import { AuditPageSchema, DepartmentSchema } from '@app/shared';
import { describe, expect, it, vi } from 'vitest';
import {
  ApiRequestError,
  request,
  requestBody,
  requestNoContent,
  UNEXPECTED_MESSAGE,
} from '@/api/http';
import { listLeaveRequests } from '@/api/leave';
import { timeIn } from '@/api/attendance';
import { failure, mockApi, noContent, ok, toResponse } from './helpers/api';
import { attendanceToday, ENGINEERING } from './helpers/fixtures';

async function errorOf(promise: Promise<unknown>): Promise<ApiRequestError> {
  const error = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  if (!(error instanceof ApiRequestError)) throw new Error('Expected an ApiRequestError');
  return error;
}

const get = () => request(DepartmentSchema, '/x');

describe('API client', () => {
  it('unwraps the envelope', async () => {
    mockApi({ 'GET /x': ok(ENGINEERING) });
    await expect(get()).resolves.toEqual(ENGINEERING);
  });

  it('takes status, code and message from an API error body', async () => {
    mockApi({ 'GET /x': failure('FORBIDDEN') });
    const error = await errorOf(get());
    expect(error).toMatchObject({
      status: 403,
      code: 'FORBIDDEN',
      message: 'You do not have permission to do this',
    });
  });

  it.each([
    ['another non-2xx', { status: 502, body: '<html>' }, 502],
    ['an empty 200', { status: 200 }, 200],
    ['a body that fails the schema', ok({ id: 'nope' }), 200],
  ])('reports %s as unexpected', async (_name, reply, status) => {
    mockApi({ 'GET /x': reply });
    const error = await errorOf(get());
    expect(error).toMatchObject({ status, code: null, message: UNEXPECTED_MESSAGE, details: [] });
  });

  it('reports a rejected fetch', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const error = await errorOf(get());
    expect(error).toMatchObject({ status: null, code: null, message: UNEXPECTED_MESSAGE });
  });

  it('accepts only 204 from a 204 endpoint and reads no body', async () => {
    mockApi({ 'DELETE /x': noContent });
    await expect(requestNoContent('/x', { method: 'DELETE' })).resolves.toBeUndefined();

    mockApi({ 'DELETE /x': { status: 200 } });
    const error = await errorOf(requestNoContent('/x', { method: 'DELETE' }));
    expect(error).toMatchObject({ status: 200, code: null });
  });

  it('parses a paged body as a whole', async () => {
    mockApi({ 'GET /audit-log': { status: 200, body: { data: [], total: 0 } } });
    await expect(requestBody(AuditPageSchema, '/audit-log')).resolves.toEqual({
      data: [],
      total: 0,
    });
  });

  it('sends {} with a content type for POST, and neither for GET', async () => {
    const fetchMock = vi.fn().mockResolvedValue(toResponse(ok(attendanceToday())));
    vi.stubGlobal('fetch', fetchMock);
    await timeIn({});
    expect(fetchMock).toHaveBeenLastCalledWith('/api/v1/attendance/time-in', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    fetchMock.mockResolvedValue(toResponse(ok([])));
    await listLeaveRequests({ scope: 'mine' });
    expect(fetchMock).toHaveBeenLastCalledWith('/api/v1/leave-requests?scope=mine', {
      method: 'GET',
      credentials: 'same-origin',
    });
  });
});
