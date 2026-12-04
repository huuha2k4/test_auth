require('dotenv/config');

const assert = require('node:assert/strict');
const { createHash, randomBytes, randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { JwtService } = require('@nestjs/jwt');
const { PrismaService } = require('../dist/prisma/prisma.service.js');
const { responseCookie, startApi } = require('./http.cjs');

test('Phiên dài hạn, rotation, truy cập đồng thời và đăng xuất', {
  skip: !process.env.AUTH_TEST_DATABASE_URL && 'Cần AUTH_TEST_DATABASE_URL trỏ tới database kiểm thử đã áp dụng migration',
}, async (t) => {
  process.env.DATABASE_URL = process.env.AUTH_TEST_DATABASE_URL;
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  process.env.FRONTEND_URL = 'http://localhost:5173';
  const request = await startApi(t);
  const db = new PrismaService();
  const email = `hahome-session-qa-${randomUUID()}@example.com`;
  const password = randomBytes(24).toString('hex');
  const fullName = 'HaHome Session QA';
  t.after(async () => {
    try { await db.client.user.deleteMany({ where: { email, fullName } }); }
    finally { await db.onModuleDestroy(); }
  });

  assert.equal((await request('/auth/register', { method: 'POST', body: {
    email, fullName, password, confirmPassword: password,
  } })).status, 201);
  const login = () => request('/auth/login', { method: 'POST', body: { email, password } });
  const refresh = (cookie, options = {}) => request('/auth/refresh', { method: 'POST', headers: { Cookie: cookie }, ...options });
  const profile = (token) => request('/auth/me', { token });
  const logout = (cookie) => request('/auth/logout', { method: 'POST', headers: { Cookie: cookie } });

  const loggedIn = await login();
  assert.equal(loggedIn.status, 200);
  const initial = loggedIn.data.data;
  const cookie = responseCookie(loggedIn);
  assert.match(cookie, /^__Secure-hahome-refresh=/);
  const attributes = loggedIn.headers.get('set-cookie');
  for (const attribute of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/api/auth']) {
    assert.ok(attributes.split('; ').includes(attribute));
  }
  assert.equal(/(?:^|; )Domain=/i.test(attributes), false);
  const maxAge = Number(attributes.match(/Max-Age=(\d+)/)[1]);
  assert.ok(maxAge <= 30 * 86400 && maxAge >= 30 * 86400 - 5);
  assert.equal(initial.expiresIn, 900);
  assert.deepEqual(Object.keys(initial).sort(), ['accessToken', 'expiresIn', 'sessionId', 'user']);
  const jwt = new JwtService({ secret: process.env.JWT_SECRET });
  const claims = jwt.decode(initial.accessToken);
  assert.equal(claims.exp - claims.iat, 900);
  const expired = jwt.sign({
    sub: claims.sub, sid: claims.sid, iss: claims.iss, aud: claims.aud,
  }, { expiresIn: -10 });
  assert.equal((await profile(expired)).status, 401);

  const before = await db.client.authSession.findUniqueOrThrow({ where: { id: initial.sessionId } });
  assert.equal(before.tokenHash, createHash('sha256').update(cookie.split('=')[1]).digest('hex'));
  const concurrent = await Promise.all([refresh(cookie), refresh(cookie)]);
  assert.deepEqual(concurrent.map(({ status }) => status).sort(), [200, 409]);
  const winner = concurrent.find(({ status }) => status === 200);
  assert.equal(concurrent.find(({ status }) => status === 409).headers.get('set-cookie'), null);
  const nextCookie = responseCookie(winner);
  assert.notEqual(nextCookie, cookie);
  const cookieExpiry = (headers) => Date.parse(headers.get('set-cookie').match(/Expires=([^;]+)/i)[1]);
  assert.ok(Math.abs(cookieExpiry(winner.headers) - cookieExpiry(loggedIn.headers)) <= 1000);
  assert.equal(winner.data.data.sessionId, initial.sessionId);
  assert.notEqual(jwt.decode(winner.data.data.accessToken).jti, claims.jti);
  assert.equal((await profile(winner.data.data.accessToken)).status, 200);
  const after = await db.client.authSession.findUniqueOrThrow({ where: { id: initial.sessionId } });
  assert.equal(after.expiresAt.getTime(), before.expiresAt.getTime());
  assert.equal(after.generation, 1);
  assert.equal(after.tokenHash, createHash('sha256').update(nextCookie.split('=')[1]).digest('hex'));

  assert.equal((await refresh(nextCookie, { origin: 'https://cross-site.example' })).status, 403);
  assert.equal((await profile(initial.accessToken)).status, 200);
  // Replay an already consumed generation after the concurrency window.
  await db.client.$executeRaw`UPDATE public.auth_sessions SET rotated_at = clock_timestamp() - INTERVAL '11 seconds'
    WHERE id = ${initial.sessionId}::uuid`;
  assert.equal((await refresh(cookie)).status, 401);
  assert.equal((await refresh(nextCookie)).status, 401);
  assert.equal((await profile(winner.data.data.accessToken)).status, 401);

  const newLogin = await login();
  const newCookie = responseCookie(newLogin);
  const loggedOut = await logout(newCookie);
  assert.equal(loggedOut.status, 200);
  assert.match(loggedOut.headers.get('set-cookie'), /__Secure-hahome-refresh=;/);
  assert.equal((await refresh(newCookie)).status, 401);
  assert.equal((await profile(newLogin.data.data.accessToken)).status, 401);
  assert.equal((await logout(newCookie)).status, 200);

  const expiring = await login();
  await db.client.$executeRaw`UPDATE public.auth_sessions SET expires_at = clock_timestamp() - INTERVAL '1 second'
    WHERE id = ${expiring.data.data.sessionId}::uuid`;
  assert.equal((await refresh(responseCookie(expiring))).status, 401);
  assert.equal((await profile(expiring.data.data.accessToken)).status, 401);
});
