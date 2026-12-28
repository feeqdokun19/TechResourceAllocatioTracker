
import type { Request, Response, NextFunction } from 'express';

const allowedOrigins = new Set([
  process.env.CLIENT_URL,
  ...(process.env.NODE_ENV === 'development'
    ? ['http://localhost:5173']
    : []),
].filter((origin): origin is string => Boolean(origin)));

export function validateRequestOrigin(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const requestOrigin = req.get('origin');

  if (!requestOrigin || !allowedOrigins.has(requestOrigin)) {
    res.status(403).json({
      success: false,
      message: 'Request origin is not permitted.',
    });
    return;
  }

  next();
}
