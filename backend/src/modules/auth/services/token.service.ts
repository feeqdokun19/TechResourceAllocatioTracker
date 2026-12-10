
import jwt, {
  type JwtPayload,
  type SignOptions,
} from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';

import { AuthError } from '../errors/auth.error.js';

type TokenType = 'access' | 'refresh';

export interface VerifiedTokenPayload extends JwtPayload {
  sub: string;
  tokenType: TokenType;
  tokenVersion: number;
}

const JWT_ISSUER = 'trat-api';
const JWT_AUDIENCE = 'trat-client';
const JWT_ALGORITHM = 'HS256';

function getSecret(tokenType: TokenType): string {
  const secret =
    tokenType === 'access'
      ? process.env.JWT_ACCESS_SECRET
      : process.env.JWT_REFRESH_SECRET;

  if (!secret) {
    throw new Error(
      `Missing JWT_${tokenType.toUpperCase()}_SECRET environment variable`,
    );
  }

  return secret;
}

function getExpiry(tokenType: TokenType): SignOptions['expiresIn'] {
  return tokenType === 'access'
    ? (process.env.JWT_ACCESS_EXPIRES_IN ?? '15m') as SignOptions['expiresIn']
    : (process.env.JWT_REFRESH_EXPIRES_IN ?? '7d') as SignOptions['expiresIn'];
}

function generateToken(
  userId: string,
  tokenType: TokenType,
  tokenVersion = 0,
): string {
  if (!userId) {
    throw new Error('A valid user ID is required to generate a token');
  }

  if (!Number.isSafeInteger(tokenVersion) || tokenVersion < 0) {
    throw new Error('A valid token version is required');
  }

  return jwt.sign(
    { tokenType, tokenVersion, jti: randomUUID() },
    getSecret(tokenType),
    {
      algorithm: JWT_ALGORITHM,
      subject: userId,
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      expiresIn: getExpiry(tokenType),
    },
  );
}

function verifyToken(
  token: string,
  expectedType: TokenType,
): VerifiedTokenPayload {
  if (!token) {
    throw new AuthError(
      'INVALID_TOKEN',
      'Token is required',
      401,
    );
  }

  let decoded: string | JwtPayload;

  try {
    decoded = jwt.verify(token, getSecret(expectedType), {
      algorithms: [JWT_ALGORITHM],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });
  } catch (error) {
      if (
      error instanceof jwt.TokenExpiredError ||
      error instanceof jwt.JsonWebTokenError ||
      error instanceof jwt.NotBeforeError
    ) {
      throw new AuthError(
        'INVALID_TOKEN',
        'Invalid or expired authentication token',
        401,
      );
    }

    throw error;
  }

  if (
    typeof decoded === 'string' ||
    typeof decoded.sub !== 'string' ||
    decoded.tokenType !== expectedType ||
    (
      decoded.tokenVersion !== undefined &&
      (
        !Number.isSafeInteger(decoded.tokenVersion) ||
        (decoded.tokenVersion as number) < 0
      )
    )
  ) {
    throw new AuthError(
      'INVALID_TOKEN',
      `Invalid ${expectedType} token payload`,
      401,
    );
  }

  return {
    ...decoded,
    tokenVersion: decoded.tokenVersion ?? 0,
  } as VerifiedTokenPayload;
}

export function generateAccessToken(
  userId: string,
  tokenVersion = 0,
): string {
  return generateToken(userId, 'access', tokenVersion);
}

export function generateRefreshToken(
  userId: string,
  tokenVersion = 0,
): string {
  return generateToken(userId, 'refresh', tokenVersion);
}

export function verifyAccessToken(token: string): VerifiedTokenPayload {
  return verifyToken(token, 'access');
}

export function verifyRefreshToken(token: string): VerifiedTokenPayload {
  return verifyToken(token, 'refresh');
}
