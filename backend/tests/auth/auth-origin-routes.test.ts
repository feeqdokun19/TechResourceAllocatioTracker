import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';

import app from '../../src/app.js';

const allowedOrigin =
  process.env.CLIENT_URL ?? 'http://localhost:5173';

const untrustedOrigin = 'https://untrusted.example';

const endpoints = [
  { method: 'post' as const, path: '/api/v1/auth/login' },
  { method: 'post' as const, path: '/api/v1/auth/refresh' },
  { method: 'post' as const, path: '/api/v1/auth/logout' },
];

test('rejects requests without an Origin header on auth endpoints', async () => {
  for (const endpoint of endpoints) {
    const response = await request(app)[endpoint.method](endpoint.path);

    assert.equal(response.status, 403, endpoint.path);
    assert.equal(response.body.success, false);
    assert.equal(
      response.body.message,
      'Request origin is not permitted.',
    );
  }
});

test('rejects requests with an untrusted Origin on auth endpoints', async () => {
  for (const endpoint of endpoints) {
    const response = await request(app)
      [endpoint.method](endpoint.path)
      .set('Origin', untrustedOrigin);

    assert.equal(response.status, 403, endpoint.path);
    assert.equal(response.body.success, false);
    assert.equal(
      response.body.message,
      'Request origin is not permitted.',
    );
  }
});

test('allows the configured client Origin to reach auth controllers', async () => {
  const expectedStatuses = [400, 401, 200];

  for (const [index, endpoint] of endpoints.entries()) {
    const response = await request(app)
      [endpoint.method](endpoint.path)
      .set('Origin', allowedOrigin);

    assert.equal(response.status, expectedStatuses[index], endpoint.path);
    assert.notEqual(response.status, 403, endpoint.path);
  }
});
