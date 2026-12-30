import type { RequestHandler } from 'express';

/** Method, path, status and duration only: never the query, headers or body. */
export function createRequestLogger(log: (line: string) => void): RequestHandler {
  return (req, res, next) => {
    const start = process.hrtime.bigint();
    const path = req.originalUrl.split('?')[0];
    res.on('finish', () => {
      const milliseconds = Number(process.hrtime.bigint() - start) / 1e6;
      log(`${req.method} ${path} ${res.statusCode} ${milliseconds.toFixed(1)}ms`);
    });
    next();
  };
}
