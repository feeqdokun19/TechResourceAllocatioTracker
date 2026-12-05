import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';

import {
  loginRateLimiter,
  refreshRateLimiter,
} from '../../src/middleware/auth-rate-limit.js';

const app = express();

app.post('/login', loginRateLimiter, (_req, res) => {
  res.status(200).json({ success: true });
});

app.post('/refresh', refreshRateLimiter, (_req, res) => {
  res.status(200).json({ success: true });
});

app.post('/logout', refreshRateLimiter, (_req, res) => {
  res.status(200).json({ success: true });
});

test('allows five login requests and blocks the sixth', async () => {
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const response = await request(app).post('/login');

    assert.equal(response.status, 200);
  }

  const response = await request(app).post('/login');

  assert.equal(response.status, 429);
  assert.equal(response.body.success, false);
  assert.equal(
    response.body.message,
    'Too many login attempts. Please try again after 15 minutes.',
  );

  assert.ok(response.headers['ratelimit']);
  assert.ok(response.headers['ratelimit-policy']);
});

test('shares the 30-request limit between refresh and logout', async () => {
  for (let attempt = 1; attempt <= 30; attempt += 1) {
    const path = attempt % 2 === 0 ? '/refresh' : '/logout';
    const response = await request(app).post(path);

    assert.equal(response.status, 200);
  }

  const response = await request(app).post('/refresh');

  assert.equal(response.status, 429);
  assert.equal(response.body.success, false);
  assert.equal(
    response.body.message,
    'Too many authentication requests. Please try again later.',
  );

  assert.ok(response.headers['ratelimit']);
  assert.ok(response.headers['ratelimit-policy']);
});
