const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { randomBytes, randomUUID, createHash } = require('node:crypto');
const { test } = require('node:test');
const { JwtService } = require('@nestjs/jwt');
const sharp = require('sharp');
const { AvatarService } = require('../dist/users/avatar.service');
const { normalizeAvatar, maxAvatarBytes } = require('../dist/users/avatar-image');
const { PrismaService } = require('../dist/prisma/prisma.service');
const { startApi, responseCookie } = require('./http.cjs');

const image = (format = 'png', width = 820, height = 540) => sharp({ create: {
  width, height, channels: 4, background: { r: 38, g: 120, b: 90, alpha: 0.8 },
} }).toFormat(format).toBuffer();

test('Chuẩn hóa JPEG, PNG và WebP, từ chối MIME giả, dữ liệu lỗi và ảnh quá lớn', async () => {
  for (const format of ['jpeg', 'png', 'webp']) {
    const output = await normalizeAvatar(await image(format), `image/${format}`);
    const metadata = await sharp(output).metadata();
    assert.equal(metadata.format, 'webp');
    assert.equal(metadata.width, 512);
    assert.equal(metadata.height, 512);
  }
  const png = await image();
  await assert.rejects(normalizeAvatar(png, 'image/jpeg'), { status: 400 });
  await assert.rejects(normalizeAvatar(png.subarray(0, 20), 'image/png'), { status: 400 });
  await assert.rejects(normalizeAvatar(Buffer.alloc(maxAvatarBytes + 1), 'image/png'), { status: 413 });
});

test('Dọn ảnh mới khi DB từ chối, bảo vệ ảnh cũ và kiểm tra trạng thái commit chưa rõ', async () => {
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  const userId = randomUUID();
  const previous = `avatars/${userId}/${randomUUID()}.webp`;
  const uploaded = [];
  const deleted = [];
  const png = await image();
  let current;
  const storage = {
    presignUpload: async () => 'http://storage.invalid', head: async () => ({ size: png.length, contentType: 'image/png' }),
    download: async () => png, upload: async (key) => { uploaded.push(key); }, delete: async (key) => { deleted.push(key); },
  };
  const repository = {
    replaceAvatar: async () => { throw new Error('test database failed'); },
    findProfile: async () => ({ avatarKey: current ?? previous }),
  };
  const avatars = new AvatarService(storage, repository, {}, new JwtService());
  const first = await avatars.prepare(userId, { size: png.length, contentType: 'image/png' });
  await assert.rejects(avatars.confirm(userId, first.ticket), /test database failed/);
  assert.equal(deleted[0], uploaded[0]);
  assert.ok(deleted[1].startsWith(`avatar-uploads/${userId}/`));
  assert.equal(deleted.includes(previous), false);

  repository.replaceAvatar = async (_id, key) => { current = key; throw new Error('test connection dropped after commit'); };
  const second = await avatars.prepare(userId, { size: png.length, contentType: 'image/png' });
  await assert.rejects(avatars.confirm(userId, second.ticket), /test connection dropped after commit/);
  assert.equal(deleted.includes(current), false);
  assert.equal(deleted.length, 3);
});

test('API hồ sơ yêu cầu JWT', async (t) => {
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  const request = await startApi(t);
  for (const [method, path] of [
    ['GET', '/auth/me'], ['PATCH', '/profile'], ['POST', '/profile/avatar/uploads'],
    ['POST', '/profile/avatar/confirm'], ['DELETE', '/profile/avatar'],
  ]) assert.equal((await request(path, { method })).status, 401);
});

async function fakeStorage(t) {
  const objects = new Map();
  let down = false;
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost');
    const key = decodeURIComponent(url.pathname.slice('/avatar-qa/'.length));
    const object = objects.get(key);
    if (down) return response.writeHead(503).end();
    if (request.method === 'PUT') {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const bytes = Buffer.concat(chunks);
      const etag = `"${createHash('md5').update(bytes).digest('hex')}"`;
      objects.set(key, { bytes, etag, mime: request.headers['content-type'] });
      return response.writeHead(200, { etag }).end();
    }
    if (request.method === 'DELETE') {
      objects.delete(key);
      return response.writeHead(204).end();
    }
    if (!object) return response.writeHead(404).end();
    if (request.headers['if-match'] && request.headers['if-match'] !== object.etag) return response.writeHead(412).end();
    return response.writeHead(200, {
      'Content-Type': object.mime, 'Content-Length': object.bytes.length, ETag: object.etag,
    }).end(request.method === 'HEAD' ? undefined : object.bytes);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  Object.assign(process.env, {
    S3_ENDPOINT: `http://127.0.0.1:${server.address().port}`, S3_BUCKET: 'avatar-qa', S3_REGION: 'us-east-1',
    S3_ACCESS_KEY_ID: 'test-access-key', S3_SECRET_ACCESS_KEY: 'test-secret',
  });
  return { objects, setDown: (value) => { down = value; } };
}

test('Hồ sơ, upload riêng tư, thay ảnh, đăng nhập lại và lỗi lưu trữ', { skip: !process.env.PROFILE_TEST_DATABASE_URL }, async (t) => {
  process.env.DATABASE_URL = process.env.PROFILE_TEST_DATABASE_URL;
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  const storage = await fakeStorage(t);
  const request = await startApi(t);
  const prisma = new PrismaService();
  const userIds = [];
  t.after(async () => {
    try { await prisma.client.user.deleteMany({ where: { id: { in: userIds } } }); }
    finally { await prisma.onModuleDestroy(); }
  });
  async function account() {
    const data = { email: `${randomUUID()}@example.test`, password: 'avatar-test-password' };
    const result = await request('/auth/register', {
      method: 'POST', body: { ...data, fullName: 'Tài khoản kiểm thử', confirmPassword: data.password },
    });
    assert.equal(result.status, 201);
    const id = result.data.data.id;
    userIds.push(id);
    const login = () => request('/auth/login', { method: 'POST', body: data });
    const loggedIn = await login();
    assert.equal(loggedIn.status, 200);
    return { id, token: loggedIn.data.data.accessToken, login };
  }
  const [owner, other] = await Promise.all([account(), account()]);
  async function call(status, method, path, body, token = owner.token) {
    const response = await request(path, { method, body, token });
    assert.equal(response.status, status, `${method} ${path} ${response.data?.error?.message ?? ''}`);
    return response.data.data;
  }
  const keyOf = (url) => new URL(url).pathname.slice('/avatar-qa/'.length);
  const prepare = (size, contentType = 'image/png') => call(201, 'POST', '/profile/avatar/uploads', { size, contentType });
  const png = await image();
  const webp = await image('webp');
  async function stage(bytes, mime) {
    const grant = await prepare(bytes.length, mime);
    const signedHeaders = new URL(grant.uploadUrl).searchParams.get('X-Amz-SignedHeaders');
    assert.equal(signedHeaders, 'content-length;content-type;host');
    const upload = await fetch(grant.uploadUrl, { method: 'PUT', headers: { 'Content-Type': mime }, body: bytes });
    assert.equal(upload.status, 200);
    return grant;
  }

  await t.test('đọc hồ sơ và sửa tên, email chỉ hiển thị', async () => {
    const original = await call(200, 'GET', '/auth/me');
    assert.equal(original.avatarUrl, null);
    assert.equal(original.hasAvatar, false);
    assert.ok(original.createdAt);
    const updated = await call(200, 'PATCH', '/profile', { fullName: '  Tên Tiếng Việt  ' });
    assert.equal(updated.fullName, 'Tên Tiếng Việt');
    assert.equal(updated.email, original.email);
    assert.equal('avatarKey' in updated, false);
    await call(400, 'PATCH', '/profile', { fullName: '   ' });
    await call(400, 'PATCH', '/profile', { fullName: 'Test', email: 'new@example.test' });
    await call(400, 'PATCH', '/profile', { fullName: 'Test', userId: other.id });
  });

  let current;
  await t.test('upload, kiểm tra quyền, thay avatar, login và refresh', async () => {
    const grant = await stage(png, 'image/png');
    await call(400, 'POST', '/profile/avatar/confirm', { ticket: grant.ticket }, other.token);
    await call(401, 'GET', '/auth/me', undefined, grant.ticket);
    const first = await call(200, 'POST', '/profile/avatar/confirm', { ticket: grant.ticket });
    const old = keyOf(first.avatarUrl);
    assert.equal(first.hasAvatar, true);
    assert.match(old, new RegExp(`^avatars/${owner.id}/[a-f0-9-]{36}\\.webp$`));
    assert.ok(!storage.objects.has(keyOf(grant.uploadUrl)));
    assert.equal((await sharp(storage.objects.get(old).bytes).metadata()).format, 'webp');
    assert.equal((await call(200, 'GET', '/auth/me', undefined, other.token)).avatarUrl, null);
    const replacement = await stage(webp, 'image/webp');
    assert.ok(storage.objects.has(old));
    const second = await call(200, 'POST', '/profile/avatar/confirm', { ticket: replacement.ticket });
    current = keyOf(second.avatarUrl);
    assert.notEqual(current, old);
    assert.ok(!storage.objects.has(old));
    const signed = await fetch(second.avatarUrl);
    assert.equal(signed.headers.get('content-type'), 'image/webp');
    assert.ok((await signed.arrayBuffer()).byteLength > 0);
    const login = await owner.login();
    assert.equal(keyOf(login.data.data.user.avatarUrl), current);
    const refreshed = await request('/auth/refresh', { method: 'POST', headers: { cookie: responseCookie(login) } });
    assert.equal(refreshed.status, 200);
    assert.equal(keyOf(refreshed.data.data.user.avatarUrl), current);
    assert.equal(await prisma.client.user.findUnique({ where: { id: owner.id } }).then((row) => row.avatarKey), current);
  });

  await t.test('định dạng và kích thước sai, storage mất kết nối, xóa về mặc định', async () => {
    await call(400, 'POST', '/profile/avatar/uploads', { size: 100, contentType: 'image/svg+xml' });
    await call(400, 'POST', '/profile/avatar/uploads', { size: maxAvatarBytes + 1, contentType: 'image/png' });
    const invalid = await stage(png, 'image/jpeg');
    await call(400, 'POST', '/profile/avatar/confirm', { ticket: invalid.ticket });
    assert.ok(!storage.objects.has(keyOf(invalid.uploadUrl)));
    const missing = await prepare(png.length);
    await call(404, 'POST', '/profile/avatar/confirm', { ticket: missing.ticket });
    const temp = await stage(png, 'image/png');
    storage.setDown(true);
    const failed = await request('/profile/avatar/confirm', { method: 'POST', token: owner.token, body: { ticket: temp.ticket } });
    assert.equal(failed.status, 503);
    assert.match(failed.data.error.message, /Kho lưu trữ/);
    storage.setDown(false);
    assert.equal(keyOf((await call(200, 'GET', '/auth/me')).avatarUrl), current);
    assert.equal((await call(200, 'DELETE', '/profile/avatar')).avatarUrl, null);
    assert.ok(!storage.objects.has(current));
    assert.equal((await owner.login()).data.data.user.hasAvatar, false);
    await call(200, 'DELETE', '/profile/avatar');
  });
});
