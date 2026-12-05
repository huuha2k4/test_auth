const assert = require('node:assert/strict');
const { createHash, randomBytes, randomUUID } = require('node:crypto');
const { createServer } = require('node:http');
const { test } = require('node:test');
const sharp = require('sharp');
const { PrismaService } = require('../dist/prisma/prisma.service.js');
const { startApi } = require('./http.cjs');

const dbUrl = process.env.AI_IMAGE_TEST_DATABASE_URL;
const model = 'test-multimodal';
const root = '/ai/conversations';

async function fakeBucket(t) {
  const objects = new Map();
  const metrics = { reads: 0, puts: 0, deletes: 0, failDeletes: false };
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    const key = decodeURIComponent(url.pathname.slice('/mock-images/'.length));
    const object = objects.get(key);
    if (request.method === 'PUT') {
      if (request.headers['if-none-match'] !== '*') return response.writeHead(403).end();
      if (object) return response.writeHead(412).end();
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const bytes = Buffer.concat(chunks);
      objects.set(key, { bytes, mime: request.headers['content-type'], etag: '"' + createHash('sha256').update(bytes).digest('hex') + '"' });
      metrics.puts++;
      return response.writeHead(200).end();
    }
    if (request.method === 'DELETE') {
      if (metrics.failDeletes) return response.writeHead(503).end();
      objects.delete(key);
      metrics.deletes++;
      return response.writeHead(204).end();
    }
    if (!object) return response.writeHead(404).end();
    if (request.headers['if-match'] && request.headers['if-match'] !== object.etag) return response.writeHead(412).end();
    response.setHeader('Content-Length', object.bytes.length);
    response.setHeader('Content-Type', object.mime);
    response.setHeader('ETag', object.etag);
    if (request.method === 'HEAD') return response.writeHead(200).end();
    if (request.method === 'GET') {
      if (request.headers.authorization) assert.equal(request.headers['if-match'], object.etag);
      metrics.reads++;
      return response.writeHead(200).end(object.bytes);
    }
    return response.writeHead(405).end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  Object.assign(process.env, {
    S3_ENDPOINT: `http://127.0.0.1:${server.address().port}`, S3_BUCKET: 'mock-images',
    S3_REGION: 'auto', S3_ACCESS_KEY_ID: 'mock-access-key', S3_SECRET_ACCESS_KEY: 'mock-secret-key',
  });
  return { objects, metrics };
}

test('AI multimodal với PostgreSQL riêng, Gemini mock và S3 HTTP mock', { skip: !dbUrl }, async (t) => {
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(new URL(dbUrl).hostname) ||
    (dbUrl !== process.env.DATABASE_URL && dbUrl !== process.env.DIRECT_URL), 'Dùng PostgreSQL local hoặc database test riêng');
  Object.assign(process.env, {
    DATABASE_URL: dbUrl, JWT_SECRET: randomBytes(32).toString('hex'), FRONTEND_URL: 'http://localhost:5173',
    GEMINI_API_KEY: 'mock-gemini', GEMINI_MODEL: model, GEMINI_ALLOWED_MODELS: `${model},test-text-only`,
    GEMINI_IMAGE_MODELS: model, GEMINI_TIMEOUT_MS: '4000', GEMINI_MAX_CONTEXT_TOKENS: '32000',
  });
  const { objects, metrics } = await fakeBucket(t);
  const captured = [];
  const counted = [];
  const fetchReal = globalThis.fetch;
  let failGemini = false;
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    if (url.hostname === '127.0.0.1') return fetchReal(input, init);
    assert.equal(url.hostname, 'generativelanguage.googleapis.com');
    assert.match(url.pathname, /^\/v1beta\/models\//);
    if (!url.pathname.includes(':')) {
      return Response.json({ supportedGenerationMethods: ['generateContent', 'countTokens'], inputTokenLimit: 100000, outputTokenLimit: 8000 });
    }
    const { contents } = JSON.parse(init.body);
    if (url.pathname.endsWith(':countTokens')) {
      counted.push(contents);
      const totalTokens = contents.reduce((total, item) =>
        total + item.parts.reduce((sum, part) => sum + (part.inlineData ? 100 : part.text.length), 0), 0);
      return Response.json({ totalTokens });
    }
    assert.ok(url.pathname.endsWith(':generateContent'));
    captured.push(contents);
    if (failGemini) return Response.json({ error: { code: 503, message: 'Mock temporary error' } }, { status: 503 });
    return Response.json({
      candidates: [{ content: { role: 'model', parts: [{ text: '**Ảnh mẫu**' }] }, finishReason: 'STOP' }],
      usageMetadata: { promptTokenCount: 123, candidatesTokenCount: 7 },
    });
  });
  const request = await startApi(t);
  const prisma = new PrismaService();
  const users = [];
  t.after(async () => {
    try {
      await prisma.client.aiImageUpload.deleteMany({ where: { userId: { in: users } } });
      await prisma.client.user.deleteMany({ where: { id: { in: users } } });
    } finally {
      await prisma.onModuleDestroy();
    }
  });

  async function register() {
    const email = `${randomUUID()}@example.com`;
    const password = 'Mock-Images-Password-123';
    const registration = await request('/auth/register', {
      method: 'POST', body: { fullName: 'Image Test', email, password, confirmPassword: password },
    });
    assert.equal(registration.status, 201, JSON.stringify(registration.data));
    users.push(registration.data.data.id);
    const login = await request('/auth/login', { method: 'POST', body: { email, password } });
    assert.equal(login.status, 200);
    return { id: registration.data.data.id, token: login.data.data.accessToken };
  }
  const owner = await register();
  const stranger = await register();
  const api = (path, options) => request(path, { token: owner.token, ...options });
  async function create(config = {}) {
    const res = await api(root, { method: 'POST', body: config });
    assert.equal(res.status, 201, JSON.stringify(res.data));
    return res.data.data.id;
  }
  function code(res, status, expected) {
    assert.equal(res.status, status, JSON.stringify(res.data));
    assert.equal(res.data.error.code, expected);
  }
  const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#f0a040' } }).png().toBuffer();
  const webp = await sharp(png).webp().toBuffer();
  const jpeg = await sharp(png).jpeg().toBuffer();
  async function prepare(id, bytes, mime = 'image/png', fileName = 'ảnh mẫu.png') {
    const res = await api(`${root}/${id}/uploads`, {
      method: 'POST', body: { fileName, mimeType: mime, fileSize: bytes.length },
    });
    assert.equal(res.status, 201, JSON.stringify(res.data));
    return res.data.data;
  }
  function put(upload, bytes) {
    return fetch(upload.uploadUrl, { method: 'PUT', body: bytes, headers: upload.headers });
  }
  function send(id, content, uploads = [], key = randomUUID(), token = owner.token) {
    return request(`${root}/${id}/messages`, {
      method: 'POST', token, headers: { 'Idempotency-Key': key },
      body: { content, attachments: uploads.map(({ uploadId }) => ({ uploadId })) },
    });
  }
  async function stage(id, bytes = png, mime) {
    const upload = await prepare(id, bytes, mime);
    assert.equal((await put(upload, bytes)).status, 200);
    return upload;
  }
  function keyFor(upload) {
    return decodeURIComponent(new URL(upload.uploadUrl).pathname.slice('/mock-images/'.length));
  }
  function age(upload) {
    return prisma.client.aiImageUpload.update({
      where: { id: upload.uploadId }, data: { expiresAt: new Date(0), cleanupAfter: new Date(0) },
    });
  }
  const id = await create();
  let attached, firstResult;
  await t.test('PUT có điều kiện, gửi text với PNG/WebP và đếm token ảnh', async () => {
    const a = await stage(id, png);
    const b = await stage(id, webp, 'image/webp');
    attached = [a, b];
    assert.ok(keyFor(a).startsWith(`ai/${owner.id}/${id}/`));
    assert.match(new URL(a.uploadUrl).searchParams.get('X-Amz-SignedHeaders'), /content-length;content-type;host;if-none-match/);
    assert.equal((await put(a, png)).status, 412);
    const key = randomUUID();
    const first = await send(id, 'Mô tả hình ảnh', attached, key);
    assert.equal(first.status, 201, JSON.stringify(first.data));
    firstResult = first.data.data;
    const { userMessage, assistantMessage } = firstResult;
    assert.deepEqual(userMessage.attachments.map(({ id }) => id), attached.map(({ uploadId }) => uploadId));
    assert.equal(userMessage.attachments[0].fileSize, String(png.length));
    assert.equal(Object.hasOwn(userMessage.attachments[0], 'objectKey'), false);
    assert.deepEqual(assistantMessage.attachments, []);
    assert.equal(assistantMessage.inputTokens, 123);
    assert.deepEqual(captured.at(-1), [{ role: 'user', parts: [
      { text: 'Mô tả hình ảnh' }, { inlineData: { mimeType: 'image/png', data: png.toString('base64') } },
      { inlineData: { mimeType: 'image/webp', data: webp.toString('base64') } },
    ] }]);
    assert.deepEqual(counted.at(-1), captured.at(-1));
    const reads = metrics.reads;
    const calls = captured.length;
    assert.deepEqual((await send(id, 'Mô tả hình ảnh', attached, key)).data, first.data);
    assert.equal(metrics.reads, reads);
    assert.equal(captured.length, calls);
    code(await send(id, 'Mô tả hình ảnh', [...attached].reverse(), key), 409, 'AI_IDEMPOTENCY_CONFLICT');
    code(await send(id, 'Dùng lại', [a]), 409, 'AI_ATTACHMENT_USED');
  });

  await t.test('lịch sử, private GET, phạm vi conversation và ownership', async () => {
    const otherId = await create();
    const foreignId = firstResult.userMessage.attachments[0].id;
    const download = `${root}/${id}/attachments/${foreignId}/download`;
    const response = await api(download);
    assert.equal(response.status, 200, JSON.stringify(response.data));
    assert.equal(response.data.data.expiresIn, 120);
    assert.equal(new URL(response.data.data.downloadUrl).searchParams.get('response-cache-control'), 'private, no-store');
    const image = await fetch(response.data.data.downloadUrl);
    assert.equal(image.status, 200);
    assert.deepEqual(Buffer.from(await image.arrayBuffer()), png);
    assert.equal((await request(download)).status, 401);
    code(await request(download, { token: stranger.token }), 404, 'AI_ATTACHMENT_NOT_FOUND');
    code(await api(`${root}/${otherId}/attachments/${foreignId}/download`), 404, 'AI_ATTACHMENT_NOT_FOUND');
    code(await send(otherId, 'cross conversation', [attached[0]]), 404, 'AI_ATTACHMENT_NOT_FOUND');
    code(await send(id, 'cross owner', [attached[0]], randomUUID(), stranger.token), 404, 'AI_NOT_FOUND');
    const history = await api(`${root}/${id}/messages`);
    assert.deepEqual(history.data.data.items[1].attachments, firstResult.userMessage.attachments);
  });

  await t.test('hỏi nối tiếp mang ảnh cũ, giới hạn lịch sử và giữ lượt hoàn chỉnh', async () => {
    const next = await send(id, 'Nó có màu gì?');
    assert.equal(next.status, 201, JSON.stringify(next.data));
    assert.deepEqual(captured.at(-1).map((row) => row.role), ['user', 'model', 'user']);
    assert.equal(captured.at(-1)[0].parts.filter((part) => part.inlineData).length, 2);
    assert.equal(captured.at(-1)[2].parts[0].text, 'Nó có màu gì?');
    process.env.AI_MAX_HISTORY_IMAGES = '1';
    try {
      assert.equal((await send(id, 'Câu kế tiếp')).status, 201);
      assert.deepEqual(captured.at(-1).map((row) => row.role), ['user', 'model', 'user']);
      assert.ok(captured.at(-1).every((row) => row.parts.every((part) => !part.inlineData)));
    } finally {
      delete process.env.AI_MAX_HISTORY_IMAGES;
    }
  });

  await t.test('chỉ gửi JPEG, retry không PUT thêm và dùng đúng ảnh ban đầu', async () => {
    const target = await create();
    const upload = await stage(target, jpeg, 'image/jpeg');
    const count = metrics.puts;
    failGemini = true;
    const failed = await send(target, undefined, [upload]);
    failGemini = false;
    code(failed, 503, 'AI_GEMINI_UNAVAILABLE');
    const payload = captured.at(-1);
    assert.equal(payload[0].parts.length, 1);
    assert.deepEqual(payload[0].parts[0].inlineData, { mimeType: 'image/jpeg', data: jpeg.toString('base64') });
    const replyId = failed.data.data.messageId;
    await prisma.client.aiMessage.update({ where: { id: replyId }, data: { createdAt: new Date(0) } });
    const retried = await api(`${root}/${target}/messages/${replyId}/retry`, { method: 'POST' });
    assert.equal(retried.status, 200, JSON.stringify(retried.data));
    assert.equal(retried.data.data.userMessage.attachments[0].id, upload.uploadId);
    assert.equal(retried.data.data.assistantMessage.id, replyId);
    assert.deepEqual(captured.at(-1), payload);
    assert.equal(metrics.puts, count);
  });

  await t.test('từ chối metadata sai, ảnh hỏng, ảnh vượt pixel, file rỗng và upload chưa có', async () => {
    const target = await create();
    const noObject = await prepare(target, png);
    code(await send(target, 'not uploaded', [noObject]), 404, 'AI_ATTACHMENT_NOT_FOUND');
    code(await send(target, 'wrong mime', [await stage(target, webp, 'image/png')]), 422, 'AI_ATTACHMENT_INVALID');
    code(await send(target, 'truncated', [await stage(target, png.subarray(0, 25))]), 422, 'AI_ATTACHMENT_INVALID');
    const corrupt = Buffer.from(png);
    corrupt[corrupt.indexOf('IDAT') + 6] ^= 0xff;
    code(await send(target, 'broken content', [await stage(target, corrupt)]), 422, 'AI_ATTACHMENT_INVALID');
    const empty = await prepare(target, png);
    assert.equal((await put(empty, Buffer.alloc(0))).status, 200);
    code(await send(target, 'empty file', [empty]), 422, 'AI_ATTACHMENT_INVALID');
    process.env.AI_MAX_IMAGE_PIXELS = '16';
    try {
      code(await send(target, 'pixel limit', [await stage(target)]), 413, 'AI_ATTACHMENT_LIMIT');
    } finally {
      delete process.env.AI_MAX_IMAGE_PIXELS;
    }
    const wrongDto = await api(`${root}/${target}/messages`, { method: 'POST', body: { attachments: [null] } });
    assert.equal(wrongDto.status, 400, JSON.stringify(wrongDto.data));
    const wrongType = await api(`${root}/${target}/uploads`, { method: 'POST',
      body: { fileName: 'test.svg', fileSize: 10, mimeType: 'image/svg+xml' } });
    assert.equal(wrongType.status, 400);
    assert.equal((await api(`${root}/${target}/messages`)).data.data.total, 0);
  });

  await t.test('model ảnh, token tính cả ảnh và giới hạn số ảnh', async () => {
    const textId = await create({ model: 'test-text-only' });
    const bad = await api(`${root}/${textId}/uploads`, { method: 'POST',
      body: { fileName: 'x.png', fileSize: png.length, mimeType: 'image/png' } });
    code(bad, 422, 'AI_IMAGE_MODEL');
    assert.equal((await send(textId, 'text vẫn dùng được')).status, 201);
    const target = await create();
    const uploads = [await stage(target), await stage(target)];
    process.env.AI_MAX_IMAGES_PER_MESSAGE = '1';
    try {
      code(await send(target, 'quá số lượng', uploads), 413, 'AI_ATTACHMENT_LIMIT');
    } finally {
      delete process.env.AI_MAX_IMAGES_PER_MESSAGE;
    }
    process.env.GEMINI_MAX_CONTEXT_TOKENS = '90';
    try {
      const calls = captured.length;
      code(await send(target, '', [uploads[0]]), 422, 'AI_CONTEXT_LIMIT');
      assert.equal(captured.length, calls);
    } finally {
      process.env.GEMINI_MAX_CONTEXT_TOKENS = '32000';
    }
  });

  await t.test('hủy upload, từ chối dùng lại và dọn upload hết hạn', async () => {
    const target = await create();
    const canceled = await stage(target);
    const abandoned = await stage(target);
    const response = await api(`${root}/${target}/uploads/${canceled.uploadId}`, { method: 'DELETE' });
    assert.equal(response.status, 200);
    code(await send(target, 'đã hủy', [canceled]), 409, 'AI_ATTACHMENT_EXPIRED');
    assert.equal(objects.has(keyFor(canceled)), true);
    await age(canceled);
    await age(abandoned);
    const cleanup = await api('/ai/uploads/cleanup', { method: 'POST' });
    assert.equal(cleanup.data.data.removed, 2);
    assert.ok([canceled, abandoned].every((upload) => !objects.has(keyFor(upload))));
  });

  await t.test('xóa dữ liệu trước, lưu hàng dọn khi Tigris lỗi và thử lại an toàn', async () => {
    const other = await create();
    const unrelated = await stage(other);
    const recent = await stage(id);
    await Promise.all(attached.map(age));
    metrics.failDeletes = true;
    const response = await api(`${root}/${id}`, { method: 'DELETE' });
    metrics.failDeletes = false;
    assert.equal(response.status, 200, JSON.stringify(response.data));
    assert.equal(await prisma.client.aiMessage.count({ where: { conversationId: id } }), 0);
    assert.equal(await prisma.client.aiAttachment.count({ where: { id: { in: attached.map((upload) => upload.uploadId) } } }), 0);
    assert.ok(attached.every((upload) => objects.has(keyFor(upload))));
    assert.equal((await prisma.client.aiImageUpload.findUnique({ where: { id: recent.uploadId } })).state, 'cleanup');
    const cleanup = await api('/ai/uploads/cleanup', { method: 'POST' });
    assert.equal(cleanup.data.data.removed, attached.length);
    assert.ok(attached.every((upload) => !objects.has(keyFor(upload))));
    assert.equal(objects.has(keyFor(unrelated)), true);
    assert.equal(objects.has(keyFor(recent)), true);
  });
});
