import assert from 'node:assert/strict';
import test from 'node:test';

import { validateEnvironment } from '../../src/config/environment.js';

const validEnvironment = () => ({
  NODE_ENV: 'development',
  PORT: '5050',
  MONGODB_URI:
    'mongodb://127.0.0.1:27017/tech_resource_tracker?replicaSet=rs0',
  CLIENT_URL: 'http://localhost:5173',
  JWT_ACCESS_SECRET: 'a'.repeat(64),
  JWT_REFRESH_SECRET: 'b'.repeat(64),
  JWT_ACCESS_EXPIRES_IN: '15m',
  JWT_REFRESH_EXPIRES_IN: '7d',
});

test('accepts valid development configuration', () => {
  const config = validateEnvironment(validEnvironment());

  assert.equal(config.PORT, 5050);
  assert.equal(config.NODE_ENV, 'development');
  assert.equal(config.JWT_ACCESS_EXPIRES_IN, '15m');
});

test('applies default port and expiry values', () => {
  const environment = validEnvironment();
  delete environment.PORT;
  delete environment.JWT_ACCESS_EXPIRES_IN;
  delete environment.JWT_REFRESH_EXPIRES_IN;

  const config = validateEnvironment(environment);

  assert.equal(config.PORT, 5050);
  assert.equal(config.JWT_ACCESS_EXPIRES_IN, '15m');
  assert.equal(config.JWT_REFRESH_EXPIRES_IN, '7d');
});

test('rejects missing MongoDB URI', () => {
  const environment = validEnvironment();
  delete environment.MONGODB_URI;

  assert.throws(() => validateEnvironment(environment), /MONGODB_URI/);
});

test('rejects invalid MongoDB URI scheme', () => {
  const environment = validEnvironment();
  environment.MONGODB_URI = 'https://example.com/database';

  assert.throws(() => validateEnvironment(environment), /MongoDB connection URI/);
});

test('rejects malformed client URL', () => {
  const environment = validEnvironment();
  environment.CLIENT_URL = 'not-a-url';

  assert.throws(() => validateEnvironment(environment), /CLIENT_URL/);
});

test('rejects client URL containing a path', () => {
  const environment = validEnvironment();
  environment.CLIENT_URL = 'http://localhost:5173/app';

  assert.throws(() => validateEnvironment(environment), /HTTP\(S\) origin/);
});

test('requires HTTPS client URL in production', () => {
  const environment = validEnvironment();
  environment.NODE_ENV = 'production';

  assert.throws(() => validateEnvironment(environment), /HTTPS in production/);
});

test('rejects weak JWT secrets', () => {
  const environment = validEnvironment();
  environment.JWT_ACCESS_SECRET = 'short';

  assert.throws(() => validateEnvironment(environment), /JWT_ACCESS_SECRET/);
});

test('rejects identical JWT secrets', () => {
  const environment = validEnvironment();
  environment.JWT_REFRESH_SECRET = environment.JWT_ACCESS_SECRET;

  assert.throws(() => validateEnvironment(environment), /must be different/);
});

test('rejects invalid port', () => {
  const environment = validEnvironment();
  environment.PORT = '70000';

  assert.throws(() => validateEnvironment(environment), /PORT/);
});

test('rejects malformed JWT expiry', () => {
  const environment = validEnvironment();
  environment.JWT_ACCESS_EXPIRES_IN = 'zero';

  assert.throws(() => validateEnvironment(environment), /JWT_ACCESS_EXPIRES_IN/);
});

test('allows development startup without bootstrap secret', () => {
  const config = validateEnvironment(validEnvironment());

  assert.equal(config.DEV_BOOTSTRAP_SECRET, undefined);
});

test('rejects weak configured bootstrap secret', () => {
  const environment = {
    ...validEnvironment(),
    DEV_BOOTSTRAP_SECRET: 'short',
  };

  assert.throws(() => validateEnvironment(environment), /DEV_BOOTSTRAP_SECRET/);
});
