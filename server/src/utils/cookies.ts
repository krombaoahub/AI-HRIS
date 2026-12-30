import type { CookieOptions, Request, Response } from 'express';

export const SESSION_COOKIE = 'hris_session';

function attributes(secure: boolean): CookieOptions {
  return { httpOnly: true, sameSite: 'strict', path: '/api', secure };
}

/** The well-formed session token sent with the request, if any. */
export function readSessionToken(req: Request): string | undefined {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const separator = part.indexOf('=');
    if (separator === -1 || part.slice(0, separator).trim() !== SESSION_COOKIE) continue;
    const value = part.slice(separator + 1).trim();
    return /^[0-9a-f]{64}$/.test(value) ? value : undefined;
  }
  return undefined;
}

export function setSessionCookie(
  res: Response,
  token: string,
  maxAgeMs: number,
  secure: boolean,
): void {
  res.cookie(SESSION_COOKIE, token, { ...attributes(secure), maxAge: maxAgeMs });
}

export function clearSessionCookie(res: Response, secure: boolean): void {
  res.clearCookie(SESSION_COOKIE, attributes(secure));
}
