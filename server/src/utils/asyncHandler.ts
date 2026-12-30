import type { Request, RequestHandler, Response } from 'express';

/** Express 4 does not catch rejected promises. */
export function asyncHandler(
  handler: (req: Request, res: Response) => Promise<void> | void,
): RequestHandler {
  return (req, res, next) => {
    new Promise<void>((resolve) => resolve(handler(req, res))).catch(next);
  };
}
