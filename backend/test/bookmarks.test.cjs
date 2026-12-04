require('dotenv/config');

const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { PrismaService } = require('../dist/prisma/prisma.service.js');
const { startApi } = require('./http.cjs');

test('CRUD bookmark, quyền sở hữu và sắp xếp trên Neon', {
  skip: !process.env.DATABASE_URL && 'Cần DATABASE_URL trong backend/.env',
}, async (t) => {
  process.env.JWT_SECRET ||= randomBytes(32).toString('hex');
  process.env.FRONTEND_URL = 'http://localhost:5173';
  const request = await startApi(t);
  const db = new PrismaService();
  const fullName = 'Hacore Bookmarks QA';
  const emails = [];
  t.after(async () => {
    try {
      await db.client.user.deleteMany({ where: { email: { in: emails }, fullName } });
    } finally {
      await db.onModuleDestroy();
    }
  });

  async function account() {
    const email = `hacore-qa-${randomUUID()}@example.com`;
    emails.push(email);
    const password = randomBytes(24).toString('hex');
    const registered = await request('/auth/register', {
      method: 'POST', body: { fullName, email, password, confirmPassword: password },
    });
    assert.equal(registered.status, 201);
    const login = await request('/auth/login', { method: 'POST', body: { email, password } });
    assert.equal(login.status, 200);
    return login.data.data;
  }

  const [owner, other] = await Promise.all([account(), account()]);

  const api = (path = '', method = 'GET', body, token = owner.accessToken) =>
    request(`/bookmarks${path}`, { method, token, body });
  const add = async (name, category, description, token) => {
    const response = await api('', 'POST', { name, url: 'vercel.com', category, description }, token);
    assert.equal(response.status, 201);
    return response.data.data;
  };

  for (const [path, method] of [
    ['', 'GET'], ['', 'POST'], ['/reorder', 'PATCH'], [`/${randomUUID()}`, 'GET'],
    [`/${randomUUID()}`, 'PATCH'], [`/${randomUUID()}`, 'DELETE'], [`/${randomUUID()}/favorite`, 'PATCH'],
  ]) {
    assert.equal((await api(path, method, undefined, '')).status, 401);
  }
  const preflight = await request('/bookmarks/reorder', { method: 'OPTIONS', headers: {
    Origin: 'http://localhost:5173', 'Access-Control-Request-Method': 'PATCH', 'Access-Control-Request-Headers': 'authorization',
  } });
  assert.equal(preflight.status, 204);
  const allowedMethods = preflight.headers.get('access-control-allow-methods').split(',');
  assert.ok(allowedMethods.includes('PATCH') && allowedMethods.includes('DELETE'));

  for (const url of ['javascript:alert(1)', 'javascript:1', 'data:text/html,example', 'file:///tmp/1', 'ftp://example.com',
    'https://user:secret@example.com', 'https://example.com/?access_token=value', 'https://example.com/#?api-key=secret']) {
    assert.equal((await api('', 'POST', { name: 'Invalid', url })).status, 400);
  }
  assert.equal((await api('', 'POST', { name: 'Other', url: 'example.com', user_id: other.user.id })).status, 400);
  assert.equal((await api('', 'POST', { name: 'Other', url: 'example.com', category: 'UNKNOWN' })).status, 400);
  assert.equal((await api('?favorite=yes')).status, 400);

  const first = await add('Vercel', 'HOSTING', 'Deploy preview');
  const hidden = await add('Render', 'HOSTING', '100%');
  const last = await add('Heroku', 'HOSTING');
  const database = await add('Neon', 'DATABASE');
  const privateLink = await add('Website riêng', 'HOSTING', undefined, other.accessToken);
  assert.equal(first.url, 'https://vercel.com/');
  assert.equal('userId' in first, false);
  assert.deepEqual((await api()).data.data.map(({ id }) => id).sort(), [first.id, hidden.id, last.id, database.id].sort());
  const stored = await db.client.bookmark.findUniqueOrThrow({ where: { id: first.id } });
  assert.equal(stored.userId, owner.user.id);
  assert.equal(stored.url, first.url);
  assert.equal((await api(`/${first.id}`)).status, 200);
  assert.equal((await api('?q=PREVIEW&category=HOSTING')).data.data[0].id, first.id);
  assert.deepEqual((await api('?q=%25')).data.data.map(({ id }) => id), [hidden.id]);

  for (const [path, method, body] of [
    [`/${first.id}`, 'GET'], [`/${first.id}`, 'PATCH', { name: 'Sai chủ sở hữu' }],
    [`/${first.id}`, 'DELETE'], [`/${first.id}/favorite`, 'PATCH', { isFavorite: true }],
    ['/reorder', 'PATCH', { category: 'HOSTING', ids: [privateLink.id, first.id] }],
  ]) {
    assert.equal((await api(path, method, body, other.accessToken)).status, 404, method + ' ' + path);
  }
  assert.equal((await api('/reorder', 'PATCH', { category: 'HOSTING', ids: [last.id, database.id] })).status, 404);
  assert.equal((await api('/reorder', 'PATCH', { category: 'HOSTING', ids: [last.id, last.id.toUpperCase()] })).status, 400);
  assert.deepEqual((await api('?category=HOSTING')).data.data.map(({ id }) => id), [first.id, hidden.id, last.id]);

  const edited = await api(`/${last.id}`, 'PATCH', { name: 'Heroku mới', description: 'Hẹn giờ' });
  assert.equal(edited.status, 200);
  assert.equal(edited.data.data.name, 'Heroku mới');
  assert.ok(Date.parse(edited.data.data.updatedAt) > Date.parse(last.updatedAt));
  assert.equal((await api(`/${last.id}`, 'PATCH', { name: null })).status, 400);
  const starred = await api(`/${last.id}/favorite`, 'PATCH', { isFavorite: true });
  assert.equal(starred.status, 200);
  assert.equal(starred.data.data.isFavorite, true);
  assert.deepEqual((await api('?favorite=true')).data.data.map(({ id }) => id), [last.id]);
  assert.ok((await api('?favorite=false')).data.data.every((bookmark) => !bookmark.isFavorite));

  const reordered = await api('/reorder', 'PATCH', { category: 'HOSTING', ids: [last.id, first.id] });
  assert.equal(reordered.status, 200);
  assert.deepEqual((await api('?category=HOSTING')).data.data.map(({ id }) => id), [last.id, hidden.id, first.id]);
  const orderedRows = await db.client.bookmark.findMany({ where: { userId: owner.user.id, category: 'HOSTING' }, orderBy: { sortOrder: 'asc' } });
  assert.deepEqual(orderedRows.map(({ id, sortOrder }) => [id, sortOrder]), [[last.id, 0], [hidden.id, 1], [first.id, 2]]);
  const moved = await api(`/${first.id}`, 'PATCH', { category: 'DATABASE', description: null });
  assert.equal(moved.status, 200);
  assert.equal(moved.data.data.description, null);
  assert.deepEqual((await api('?category=DATABASE')).data.data.map(({ id }) => id), [database.id, first.id]);

  assert.equal((await api(`/${last.id}/favorite`, 'PATCH', { isFavorite: false })).data.data.isFavorite, false);
  assert.equal((await api(`/${last.id}`, 'DELETE')).status, 200);
  assert.equal((await api(`/${last.id}`)).status, 404);
  assert.equal(await db.client.bookmark.count({ where: { id: last.id } }), 0);
});
