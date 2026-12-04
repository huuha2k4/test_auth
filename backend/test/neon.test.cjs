require('dotenv/config');

const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { compare } = require('bcrypt');
const { PrismaService } = require('../dist/prisma/prisma.service.js');
const { startApi, responseCookie } = require('./http.cjs');

test('Đăng ký, đăng nhập và kiểm tra dữ liệu trên Neon', {
  skip: !process.env.DATABASE_URL && 'Cần DATABASE_URL trong backend/.env',
}, async (t) => {
  process.env.JWT_SECRET ||= randomBytes(32).toString('hex');
  const request = await startApi(t);
  const db = new PrismaService();
  const health = await request('/health/db');
  assert.equal(health.status, 200);
  assert.equal(health.data.data.status, 'up');

  const email = `hacore-qa-${randomUUID()}@example.com`;
  const password = randomBytes(24).toString('hex');
  const registration = {
    fullName: 'Hacore QA',
    email: email.toUpperCase(),
    password,
    confirmPassword: password,
  };
  let created;
  t.after(async () => {
    try {
      if (created?.id) await db.client.user.delete({ where: { id: created.id, email } });
    } catch {
      assert.fail('Không thể dọn bản ghi kiểm thử trên Neon.');
    } finally {
      await db.onModuleDestroy();
    }
  });

  const attempts = await Promise.all(Array.from({ length: 3 }, () =>
    request('/auth/register', { method: 'POST', body: registration })));
  created = attempts.find(({ status }) => status === 201)?.data?.data;
  assert.deepEqual(attempts.map(({ status }) => status).sort(), [201, 409, 409]);
  assert.equal(created.email, email);
  assert.equal('passwordHash' in created, false);
  assert.equal('password_hash' in created, false);

  const login = (body) => request('/auth/login', { method: 'POST', body });
  const badPassword = await login({ email, password: 'incorrect-password' });
  const unknownAccount = await login({ email: `missing-${randomUUID()}@example.com`, password });
  assert.equal(badPassword.status, 401);
  assert.equal(unknownAccount.status, 401);
  assert.deepEqual(badPassword.data, unknownAccount.data);

  const loggedIn = await login({ email: registration.email, password });
  assert.equal(loggedIn.status, 200);
  const { user, accessToken } = loggedIn.data.data;
  assert.equal('passwordHash' in user, false);
  assert.equal(user.id, created.id);
  assert.ok(user.lastLoginAt);

  const dbRow = await db.client.user.findUniqueOrThrow({ where: { id: user.id } });
  assert.equal(dbRow.fullName, registration.fullName);
  assert.equal(dbRow.email, email);
  assert.ok(await compare(password, dbRow.passwordHash));
  assert.equal(dbRow.lastLoginAt.toISOString(), user.lastLoginAt);

  const parallel = await Promise.all(Array.from({ length: 15 }, () => request('/auth/me', { token: accessToken })));
  assert.ok(parallel.every(({ status, data }) => status === 200 && data.data.id === user.id));
  assert.equal((await request('/auth/logout', { method: 'POST', headers: { Cookie: responseCookie(loggedIn) } })).status, 200);
  assert.equal((await request('/auth/me', { token: accessToken })).status, 401);
});
