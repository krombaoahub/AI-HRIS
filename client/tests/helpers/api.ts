import { ApiErrorSchema, ERROR_MESSAGES, ERROR_STATUS, type ErrorCode } from '@app/shared';
import { vi } from 'vitest';

export interface Reply {
  status: number;
  body?: unknown;
}

export interface Call {
  method: string;
  path: string;
  query: Record<string, string>;
  body: unknown;
}

type Handler = Reply | ((call: Call) => Reply | Promise<Reply>);

export const ok = (data: unknown, status = 200): Reply => ({ status, body: { data } });
export const noContent: Reply = { status: 204 };

export function failure(code: Exclude<ErrorCode, 'VALIDATION_ERROR'>): Reply {
  const status = ERROR_STATUS[code];
  const body = ApiErrorSchema.parse({ status, code, message: ERROR_MESSAGES[code], details: [] });
  return { status, body };
}

export function toResponse({ status, body }: Reply) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async (): Promise<unknown> => {
      if (body === undefined) throw new SyntaxError('Unexpected end of JSON input');
      return body;
    },
  };
}

/** Routes are keyed like "GET /auth/me". Returns the requests made, in order. */
export function mockApi(routes: Record<string, Handler>) {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: { method: string; body?: string }) => {
      const parsed = new URL(url, 'http://localhost');
      const call: Call = {
        method: init.method,
        path: parsed.pathname.replace('/api/v1', ''),
        query: Object.fromEntries(parsed.searchParams),
        body: init.body === undefined ? undefined : JSON.parse(init.body),
      };
      calls.push(call);
      const handler = routes[`${call.method} ${call.path}`];
      if (handler === undefined) return toResponse(failure('ROUTE_NOT_FOUND'));
      return toResponse(typeof handler === 'function' ? await handler(call) : handler);
    }),
  );
  const sent = (route: string) => calls.filter((call) => `${call.method} ${call.path}` === route);
  return { calls, sent };
}
