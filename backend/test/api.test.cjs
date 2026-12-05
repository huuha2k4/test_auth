const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { JwtService } = require('@nestjs/jwt');
const { startApi } = require('./http.cjs');

test('Hợp đồng API local với database chưa cấu hình', async (t) => {
  delete process.env.DATABASE_URL;
  process.env.NODE_ENV = 'production';
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  process.env.FRONTEND_URL = 'http://localhost:5173';
  const request = await startApi(t);

  const health = await request('/health');
  assert.equal(health.status, 200);
  assert.deepEqual(health.data, { success: true, data: { status: 'up' } });
  assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(health.headers.get('cache-control'), 'no-store');

  const db = await request('/health/db');
  assert.equal(db.status, 503);
  assert.equal(db.data.success, false);
  assert.deepEqual(Object.keys(db.data.data).sort(), ['responseTimeMs', 'status']);
  assert.equal(db.data.data.status, 'down');
  assert.ok(db.data.data.responseTimeMs >= 0);

  const allowed = await request('/auth/me', { method: 'OPTIONS', headers: {
    Origin: process.env.FRONTEND_URL,
    'Access-Control-Request-Method': 'GET',
    'Access-Control-Request-Headers': 'Authorization',
  } });
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get('access-control-allow-origin'), process.env.FRONTEND_URL);
  assert.equal(allowed.headers.get('access-control-allow-credentials'), 'true');
  const blocked = await request('/health', { headers: { Origin: 'https://other.example' } });
  assert.equal(blocked.headers.get('access-control-allow-origin'), null);

  const register = (overrides) => request('/auth/register', { method: 'POST', body: {
    fullName: 'Hacore API Test',
    email: 'account@example.com',
    password: 'test-password',
    confirmPassword: 'test-password',
    ...overrides,
  } });
  assert.equal((await register({ email: 'invalid' })).status, 400);
  assert.equal((await register({ confirmPassword: 'different' })).status, 400);
  const longPassword = 'ế'.repeat(25);
  assert.equal((await register({ password: longPassword, confirmPassword: longPassword })).status, 400);
  assert.equal((await register({ unexpectedField: 1 })).status, 400);
  assert.equal((await register({})).status, 503);
  assert.equal((await request('/auth/me')).status, 401);
  assert.equal((await request('/auth/refresh', { method: 'POST' })).status, 401);
  for (const endpoint of ['/auth/login', '/auth/refresh', '/auth/logout']) {
    assert.equal((await request(endpoint, { method: 'POST', origin: 'https://other.example' })).status, 403);
    assert.equal((await request(endpoint, { method: 'POST', origin: null })).status, 403);
  }

  const jwt = new JwtService({ secret: process.env.JWT_SECRET });
  const claims = { sub: randomUUID(), sid: randomUUID(), iss: 'hacore-auth', aud: 'hacore-auth-web' };
  const expired = jwt.sign(claims, { expiresIn: -10 });
  const valid = jwt.sign(claims, { expiresIn: 60 });
  const missingExpiry = jwt.sign(claims);
  assert.equal((await request('/auth/me', { token: expired })).status, 401);
  assert.equal((await request('/auth/me', { token: missingExpiry })).status, 401);
  const { sid, ...legacyClaims } = claims;
  assert.equal((await request('/auth/me', { token: jwt.sign(legacyClaims, { expiresIn: 60 }) })).status, 401);
  assert.equal((await request('/auth/me', { token: valid })).status, 503);
  const logout = await request('/auth/logout', { method: 'POST', token: valid });
  assert.equal(logout.status, 200);
  assert.equal(logout.data.success, true);
  assert.equal((await request('/docs-json')).status, 404);

  const parallel = await Promise.all(Array.from({ length: 15 }, () => request('/health')));
  assert.ok(parallel.every(({ status }) => status === 200));
});

test('Swagger hiển thị các endpoint local trong development', async (t) => {
  process.env.NODE_ENV = 'development';
  delete process.env.VERCEL;
  const request = await startApi(t);
  assert.equal((await request('/docs')).status, 200);
  const spec = await request('/docs-json');
  assert.equal(spec.status, 200);
  assert.ok(spec.data.paths['/api/knowledge/search'].get.security);
  assert.ok(spec.data.paths['/api/knowledge/folders/tree'].get.security);
  assert.ok(spec.data.paths['/api/knowledge/documents/{id}'].patch.security);
  assert.ok(spec.data.paths['/api/profile'].patch.security);
  assert.ok(spec.data.paths['/api/profile/avatar/confirm'].post.security);
  assert.ok(spec.data.paths['/api/auth/refresh'].post);
  assert.ok(spec.data.components.securitySchemes.bearer);
  assert.ok(spec.data.paths['/api/bookmarks/reorder'].patch.security);
});
