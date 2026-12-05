

import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

import {
  generateAccessToken,
  generateRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
} from '../../src/modules/auth/services/token.service.js';

import { AuthError } from '../../src/modules/auth/errors/auth.error.js';

const TEST_USER_ID = '507f1f77bcf86cd799439011';

before(() => {
  process.env.JWT_ACCESS_SECRET ??= 'test-access-secret-for-token-tests';
  process.env.JWT_REFRESH_SECRET ??= 'test-refresh-secret-for-token-tests';
  process.env.JWT_ACCESS_EXPIRES_IN = '15m';
  process.env.JWT_REFRESH_EXPIRES_IN = '7d';
});

test('generates and verifies a valid access token', () => {
  const token = generateAccessToken(TEST_USER_ID);
  const payload = verifyAccessToken(token);

  assert.equal(payload.sub, TEST_USER_ID);
  assert.equal(payload.tokenType, 'access');
  assert.equal(payload.iss, 'trat-api');
  assert.equal(payload.aud, 'trat-client');
  assert.ok(payload.exp);
});

test('generates and verifies a valid refresh token', () => {
  const token = generateRefreshToken(TEST_USER_ID);
  const payload = verifyRefreshToken(token);

  assert.equal(payload.sub, TEST_USER_ID);
  assert.equal(payload.tokenType, 'refresh');
  assert.equal(payload.iss, 'trat-api');
  assert.equal(payload.aud, 'trat-client');
  assert.ok(payload.exp);
});

test('generates unique JWT IDs for repeated access and refresh tokens', () => {
  const accessTokens = Array.from(
    { length: 10 },
    () => generateAccessToken(TEST_USER_ID),
  );

  const refreshTokens = Array.from(
    { length: 10 },
    () => generateRefreshToken(TEST_USER_ID),
  );

  const getJti = (token: string): string => {
    const payload = jwt.decode(token);

    assert.ok(payload && typeof payload === 'object');
    assert.equal(typeof payload.jti, 'string');

    return payload.jti as string;
  };

  const accessJtis = accessTokens.map(getJti);
  const refreshJtis = refreshTokens.map(getJti);

  assert.equal(
    new Set(accessJtis).size,
    accessTokens.length,
    'Every access token must have a unique JWT ID.',
  );

  assert.equal(
    new Set(refreshJtis).size,
    refreshTokens.length,
    'Every refresh token must have a unique JWT ID.',
  );

  for (const token of accessTokens) {
    assert.equal(verifyAccessToken(token).sub, TEST_USER_ID);
  }

  for (const token of refreshTokens) {
    assert.equal(verifyRefreshToken(token).sub, TEST_USER_ID);
  }
});

test('rejects an access token when verified as a refresh token', () => {
  const token = generateAccessToken(TEST_USER_ID);

  assert.throws(
    () => verifyRefreshToken(token),
    (error: unknown) =>
      error instanceof AuthError &&
      error.code === 'INVALID_TOKEN' &&
      error.statusCode === 401,
  );
});

test('rejects a refresh token when verified as an access token', () => {
  const token = generateRefreshToken(TEST_USER_ID);

  assert.throws(
    () => verifyAccessToken(token),
    (error: unknown) =>
      error instanceof AuthError &&
      error.code === 'INVALID_TOKEN' &&
      error.statusCode === 401,
  );
});

test('rejects a token signed with an incorrect secret', () => {
  const token = jwt.sign(
    { tokenType: 'access' },
    'incorrect-test-secret',
    {
      algorithm: 'HS256',
      subject: TEST_USER_ID,
      issuer: 'trat-api',
      audience: 'trat-client',
      expiresIn: '15m',
    },
  );

  assert.throws(
    () => verifyAccessToken(token),
    (error: unknown) =>
      error instanceof AuthError &&
      error.code === 'INVALID_TOKEN',
  );
});

test('rejects an expired access token', () => {
  const token = jwt.sign(
    { tokenType: 'access' },
    process.env.JWT_ACCESS_SECRET!,
    {
      algorithm: 'HS256',
      subject: TEST_USER_ID,
      issuer: 'trat-api',
      audience: 'trat-client',
      expiresIn: -1,
    },
  );

  assert.throws(
    () => verifyAccessToken(token),
    (error: unknown) =>
      error instanceof AuthError &&
      error.code === 'INVALID_TOKEN',
  );
});

test('rejects an expired refresh token', () => {
  const token = jwt.sign(
    { tokenType: 'refresh' },
    process.env.JWT_REFRESH_SECRET!,
    {
      algorithm: 'HS256',
      subject: TEST_USER_ID,
      issuer: 'trat-api',
      audience: 'trat-client',
      expiresIn: -1,
    },
  );

  assert.throws(
    () => verifyRefreshToken(token),
    (error: unknown) =>
      error instanceof AuthError &&
      error.code === 'INVALID_TOKEN',
  );
});

test('rejects an empty access token', () => {
  assert.throws(
    () => verifyAccessToken(''),
    (error: unknown) =>
      error instanceof AuthError &&
      error.code === 'INVALID_TOKEN',
  );
});

test('rejects an empty refresh token', () => {
  assert.throws(
    () => verifyRefreshToken(''),
    (error: unknown) =>
      error instanceof AuthError &&
      error.code === 'INVALID_TOKEN',
  );
});

test('rejects a token with an incorrect issuer', () => {
  const token = jwt.sign(
    { tokenType: 'access' },
    process.env.JWT_ACCESS_SECRET!,
    {
      algorithm: 'HS256',
      subject: TEST_USER_ID,
      issuer: 'incorrect-issuer',
      audience: 'trat-client',
      expiresIn: '15m',
    },
  );

  assert.throws(
    () => verifyAccessToken(token),
    (error: unknown) =>
      error instanceof AuthError &&
      error.code === 'INVALID_TOKEN',
  );
});

test('rejects a token with an incorrect audience', () => {
  const token = jwt.sign(
    { tokenType: 'access' },
    process.env.JWT_ACCESS_SECRET!,
    {
      algorithm: 'HS256',
      subject: TEST_USER_ID,
      issuer: 'trat-api',
      audience: 'incorrect-audience',
      expiresIn: '15m',
    },
  );

  assert.throws(
    () => verifyAccessToken(token),
    (error: unknown) =>
      error instanceof AuthError &&
      error.code === 'INVALID_TOKEN',
  );
});

test('rejects a token with an invalid subject', () => {
  const token = jwt.sign(
    { tokenType: 'access' },
    process.env.JWT_ACCESS_SECRET!,
    {
      algorithm: 'HS256',
      issuer: 'trat-api',
      audience: 'trat-client',
      expiresIn: '15m',
    },
  );

  assert.throws(
    () => verifyAccessToken(token),
    (error: unknown) =>
      error instanceof AuthError &&
      error.code === 'INVALID_TOKEN',
  );
});

test('rejects an empty user ID when generating tokens', () => {
  assert.throws(
    () => generateAccessToken(''),
    /A valid user ID is required/,
  );

  assert.throws(
    () => generateRefreshToken(''),
    /A valid user ID is required/,
  );
});
