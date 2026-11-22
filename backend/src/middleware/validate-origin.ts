
import type { Request, Response, NextFunction } from 'express';

const allowedOrigin = process.env.CLIENT_URL ?? 'http://localhost:5173';

export function validateRequestOrigin(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const requestOrigin = req.get('origin');

  if (!requestOrigin || requestOrigin !== allowedOrigin) {
    res.status(403).json({
      success: false,
      message: 'Request origin is not permitted.',
    });
    return;
  }

  next();
}
