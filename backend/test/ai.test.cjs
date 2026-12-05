const assert = require('node:assert/strict');
const { randomUUID, randomBytes } = require('node:crypto');
const { test } = require('node:test');
const { once } = require('node:events');
const { PrismaService } = require('../dist/prisma/prisma.service.js');
const { startApi } = require('./http.cjs');

const firstModel = 'test-gemini';
const secondModel = 'test-gemini-alt';
const markdown = '  **Ví dụ**\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n```js\nconst x = 1;\n```\n\n$x^2$\n';
const dbUrl = process.env.AI_TEST_DATABASE_URL;
const root = '/ai/conversations';

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function upstream(status, message = 'Mock upstream error') {
  return json({ error: { code: status, message, status: 'MOCK' } }, status);
}

function success(text = markdown, usageMetadata = { promptTokenCount: 17, candidatesTokenCount: 29 }) {
  return json({
    candidates: [{ content: { role: 'model', parts: [{ text: 'private thought', thought: true }, { text }] }, finishReason: 'STOP' }],
    usageMetadata,
  });
}

test('AI API trên PostgreSQL kiểm thử và Gemini HTTP mock', { skip: !dbUrl }, async (t) => {
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(dbUrl).hostname) ||
    dbUrl !== process.env.DATABASE_URL && dbUrl !== process.env.DIRECT_URL,
  'AI_TEST_DATABASE_URL phải là PostgreSQL local hoặc database test riêng.');
  Object.assign(process.env, {
    DATABASE_URL: dbUrl,
    JWT_SECRET: randomBytes(32).toString('hex'),
    FRONTEND_URL: 'http://localhost:5173',
    GEMINI_API_KEY: 'mock-key',
    GEMINI_MODEL: firstModel,
    GEMINI_ALLOWED_MODELS: [firstModel, secondModel, 'missing-model', 'unsupported-model'].join(','),
    GEMINI_TIMEOUT_MS: '2000',
    GEMINI_MAX_CONTEXT_TOKENS: '32000',
    GEMINI_MAX_OUTPUT_TOKENS: '8192',
  });
  const payloads = [];
  const mocks = new Map();
  const fetch = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    if (url.hostname === '127.0.0.1') return fetch(input, init);
    assert.equal(url.hostname, 'generativelanguage.googleapis.com');
    assert.match(url.pathname, /^\/v1beta\/models\//);
    const [, model, method] = /\/models\/([^:]+)(?::([^/]+))?$/.exec(url.pathname);
    if (!method) {
      if (model === 'missing-model') return upstream(404);
      return json({
        displayName: model.toUpperCase(), inputTokenLimit: 100_000, outputTokenLimit: 4096,
        supportedGenerationMethods: model === 'unsupported-model' ? ['embedContent'] : ['generateContent', 'countTokens'],
      });
    }
    const body = JSON.parse(init.body);
    const texts = body.contents.map(({ role, parts }) => [role, parts[0].text]);
    if (method === 'countTokens') return json({ totalTokens: texts.reduce((total, [, text]) => total + text.length, 0) });
    assert.equal(method, 'generateContent');
    payloads.push({ model, texts, config: body.generationConfig });
    return mocks.get(texts.at(-1)[1])?.(init.signal) ?? success();
  });
  const request = await startApi(t);
  const db = new PrismaService();
  const emails = [];
  t.after(async () => {
    try {
      await db.client.user.deleteMany({ where: { email: { in: emails } } });
    } finally {
      await db.onModuleDestroy();
    }
  });

  async function register() {
    const email = `ai-test-${randomUUID()}@example.com`;
    emails.push(email);
    const password = 'StrongPassword!24';
    const result = await request('/auth/register', { method: 'POST', body: { fullName: 'AI Test', email, password, confirmPassword: password } });
    assert.equal(result.status, 201, JSON.stringify(result.data));
    const login = await request('/auth/login', { method: 'POST', body: { email, password } });
    assert.equal(login.status, 200);
    return login.data.data.accessToken;
  }
  const token = await register();
  const other = await register();
  const isolated = await register();
  const failureToken = await register();
  const api = (path, options = {}) => request(path, { token, ...options });
  const post = (path, body, options = {}) => api(path, { method: 'POST', body, ...options });
  const patch = (path, body, options = {}) => api(path, { method: 'PATCH', body, ...options });
  async function create(body = {}, access = token) {
    const result = await post(root, body, { token: access });
    assert.equal(result.status, 201, JSON.stringify(result.data));
    return result.data.data;
  }
  const send = (id, content, key = randomUUID(), access = token) =>
    post(`${root}/${id}/messages`, { content }, { token: access, headers: key ? { 'Idempotency-Key': key } : {} });
  const retry = (id, messageId, access = token) =>
    post(`${root}/${id}/messages/${messageId}/retry`, undefined, { token: access });
  const list = (id, options = {}) => api(`${root}/${id}/messages`, options);
  function code(result, status, expected) {
    assert.equal(result.status, status, JSON.stringify(result.data));
    assert.equal(result.data.error.code, expected);
  }
  let id;
  let second;
  let firstTurn;

  await t.test('tạo và đọc chi tiết hội thoại', async () => {
    const conversation = await create();
    id = conversation.id;
    assert.equal(conversation.title, 'Cuộc trò chuyện mới');
    assert.equal(conversation.model, firstModel);
    assert.deepEqual((await api(`${root}/${id}`)).data.data, conversation);
  });

  await t.test('danh sách, đổi tên, ghim và bỏ ghim', async () => {
    second = (await create({ title: 'Tiêu đề riêng' })).id;
    assert.equal((await patch(`${root}/${second}`, { title: 'Tiêu đề đã đổi' })).data.data.title, 'Tiêu đề đã đổi');
    assert.equal((await patch(`${root}/${id}/pin`, { isPinned: true })).data.data.isPinned, true);
    assert.equal((await api(root)).data.data.items[0].id, id);
    assert.equal((await patch(`${root}/${id}/pin`, { isPinned: false })).data.data.isPinned, false);
  });

  await t.test('câu hỏi đầu tiên, Markdown nguyên bản, token, title tự động và BigInt', async () => {
    const result = await send(id, 'JWT là gì? %_');
    assert.equal(result.status, 201, JSON.stringify(result.data));
    firstTurn = result.data.data;
    assert.equal(typeof firstTurn.userMessage.sequenceNo, 'string');
    assert.ok(BigInt(firstTurn.userMessage.sequenceNo) > BigInt(Number.MAX_SAFE_INTEGER));
    assert.equal(firstTurn.assistantMessage.sequenceNo, String(BigInt(firstTurn.userMessage.sequenceNo) + 1n));
    assert.equal(firstTurn.assistantMessage.content, markdown);
    assert.equal(firstTurn.assistantMessage.inputTokens, 17);
    assert.equal(firstTurn.assistantMessage.outputTokens, 29);
    assert.ok(firstTurn.assistantMessage.responseTimeMs >= 0);
    assert.equal(payloads.at(-1).config.maxOutputTokens, 4096);
    assert.equal((await api(`${root}/${id}`)).data.data.title, 'JWT là gì? %_');
  });

  await t.test('nhiều lượt, thứ tự role và câu hỏi mới xuất hiện đúng một lần', async () => {
    assert.equal((await send(id, 'Khác Session thế nào?')).status, 201);
    assert.equal((await send(id, 'Ví dụ nữa?')).status, 201);
    assert.deepEqual(payloads.at(-1).texts, [
      ['user', 'JWT là gì? %_'], ['model', markdown], ['user', 'Khác Session thế nào?'],
      ['model', markdown], ['user', 'Ví dụ nữa?'],
    ]);
  });

  await t.test('mở từ Nest instance khác, đổi model và tiếp tục hỏi', async (sub) => {
    const fresh = await startApi(sub);
    assert.equal((await fresh(`${root}/${id}/messages`, { token })).data.data.total, 6);
    assert.equal((await patch(`${root}/${id}`, { model: secondModel })).status, 200);
    const response = await fresh(`${root}/${id}/messages`, { method: 'POST', token, body: { content: 'Mở lại' } });
    assert.equal(response.status, 201);
    assert.equal(payloads.at(-1).model, secondModel);
    assert.equal(payloads.at(-1).texts.length, 7);
  });

  await t.test('cách ly ngữ cảnh và giữ title do người dùng chọn', async () => {
    assert.equal((await send(second, 'Chỉ xuất hiện ở hội thoại 2')).status, 201);
    assert.deepEqual(payloads.at(-1).texts, [['user', 'Chỉ xuất hiện ở hội thoại 2']]);
    assert.equal((await api(`${root}/${second}`)).data.data.title, 'Tiêu đề đã đổi');
  });

  await t.test('tìm theo tên và nội dung, escape wildcard, phân trang hai danh sách', async () => {
    assert.equal((await api(`${root}?q=tiÊu%20đề`)).data.data.items[0].id, second);
    assert.deepEqual((await api(`${root}?q=Session`)).data.data.items.map((item) => item.id), [id]);
    assert.deepEqual((await api(`${root}?q=%25_`)).data.data.items.map((item) => item.id), [id]);
    const page = (await api(`${root}?page=2&limit=1`)).data.data;
    assert.equal(page.items.length, 1);
    assert.equal(page.total, 2);
    const messages = (await api(`${root}/${id}/messages?page=2&limit=2`)).data.data;
    assert.equal(messages.items.length, 2);
    assert.equal(messages.total, 8);
    assert.ok(BigInt(messages.items[0].sequenceNo) > BigInt(messages.items[1].sequenceNo));
  });

  await t.test('JWT, ownership trên mọi thao tác và model ngoài allowlist', async () => {
    assert.equal((await request('/ai/models')).status, 401);
    assert.equal((await request(root)).status, 401);
    assert.equal((await api(root, { token: other })).data.data.total, 0);
    for (const [path, method, body] of [
      [`${root}/${id}`, 'GET'], [`${root}/${id}`, 'PATCH', { title: 'Other' }],
      [`${root}/${id}/pin`, 'PATCH', { isPinned: true }], [`${root}/${id}`, 'DELETE'],
      [`${root}/${id}/messages`, 'GET'], [`${root}/${id}/messages`, 'POST', { content: 'Other' }],
      [`${root}/${id}/messages/${firstTurn.assistantMessage.id}/retry`, 'POST'],
    ]) code(await api(path, { method, body, token: other }), 404, 'AI_NOT_FOUND');
    for (const model of ['not-allowed', 'missing-model', 'unsupported-model']) {
      code(await post(root, { model }), 400, 'AI_INVALID_MODEL');
    }
    const models = (await api('/ai/models')).data.data;
    assert.deepEqual(models.map(({ id }) => id), [firstModel, secondModel]);
    assert.equal(models[0].isDefault, true);
  });

  await t.test('DTO, giới hạn body và CORS cho Idempotency-Key', async () => {
    for (const body of [{ content: '  ' }, { content: null }, { content: '\u0000' }, { content: 'x'.repeat(12001) }, { content: 'ok', userId: randomUUID() }]) {
      assert.equal((await post(`${root}/${id}/messages`, body)).status, 400);
    }
    assert.equal((await post(`${root}/${id}/messages`, { content: 'x'.repeat(66000) })).status, 413);
    const preflight = await request(`${root}/${id}/messages`, { method: 'OPTIONS', headers: {
      'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'Idempotency-Key',
    } });
    assert.match(preflight.headers.get('access-control-allow-headers'), /Idempotency-Key/i);
  });

  await t.test('double-click và hai instance đồng thời, hội thoại khác vẫn chạy', async (sub) => {
    const otherApi = await startApi(sub);
    const target = (await create({}, isolated)).id;
    const independent = (await create({}, isolated)).id;
    const key = randomUUID();
    const inflight = Promise.withResolvers();
    const started = Promise.withResolvers();
    mocks.set('Giữ phản hồi', () => { started.resolve(); return inflight.promise; });
    const first = send(target, 'Giữ phản hồi', key, isolated);
    await Promise.race([started.promise, first.then((result) => assert.fail(JSON.stringify(result.data)))]);
    try {
      const pending = (await list(target, { token: isolated })).data.data.items[0];
      assert.equal(pending.status, 'pending');
      const duplicate = await otherApi(`${root}/${target.toUpperCase()}/messages`, { token: isolated, method: 'POST',
        body: { content: 'Giữ phản hồi' }, headers: { 'Idempotency-Key': key } });
      code(duplicate, 409, 'AI_TURN_IN_PROGRESS');
      code(await send(target, 'Câu hỏi khác', randomUUID(), isolated), 409, 'AI_TURN_IN_PROGRESS');
      assert.equal((await send(independent, 'Chạy đồng thời', randomUUID(), isolated)).status, 201);
    } finally {
      inflight.resolve(success());
    }
    const complete = await first;
    assert.equal(complete.status, 201);
    const replay = await send(target, 'Giữ phản hồi', key, isolated);
    assert.deepEqual(replay.data, complete.data);
    assert.equal(payloads.filter(({ texts }) => texts.at(-1)[1] === 'Giữ phản hồi').length, 1);
    code(await send(target, 'Khác nội dung', key, isolated), 409, 'AI_IDEMPOTENCY_CONFLICT');
    const noKey = await send(target, 'Giữ phản hồi', null, isolated);
    assert.deepEqual(noKey.data, complete.data);
  });

  let failureConversation;
  await t.test('429, 503, 500, khóa sai, lỗi mạng, rỗng và safety filter', async (sub) => {
    failureConversation = (await create({}, failureToken)).id;
    for (const [question, mock, status, expected] of [
      ['quota', () => upstream(429), 429, 'AI_GEMINI_RATE_LIMIT'],
      ['unavailable', () => upstream(503), 503, 'AI_GEMINI_UNAVAILABLE'],
      ['server error', () => upstream(500), 503, 'AI_GEMINI_UNAVAILABLE'],
      ['auth', () => upstream(400, 'API_KEY_INVALID'), 503, 'AI_GEMINI_CONFIG'],
      ['network', () => { throw new TypeError('fetch failed'); }, 503, 'AI_GEMINI_NETWORK'],
      ['empty', () => success('  '), 502, 'AI_GEMINI_EMPTY'],
      ['blocked', () => json({ promptFeedback: { blockReason: 'SAFETY' } }), 422, 'AI_GEMINI_BLOCKED'],
    ]) {
      await sub.test(expected + ' ' + question, async () => {
        mocks.set(question, mock);
        const result = await send(failureConversation, question, randomUUID(), failureToken);
        code(result, status, expected);
        const messages = (await list(failureConversation, { token: failureToken })).data.data.items;
        assert.equal(messages[0].id, result.data.data.messageId);
        assert.equal(messages[0].status, 'failed');
        assert.equal(messages[0].errorCode, expected);
        assert.equal(messages[1].content, question);
        assert.equal(payloads.filter(({ texts }) => texts.at(-1)[1] === question).length, 1);
      });
    }
  });

  await t.test('timeout hủy request SDK và đánh dấu failed', async () => {
    process.env.GEMINI_TIMEOUT_MS = '50';
    mocks.set('timeout', async (signal) => {
      await once(signal, 'abort');
      throw signal.reason;
    });
    try {
      code(await send(failureConversation, 'timeout', randomUUID(), failureToken), 504, 'AI_GEMINI_TIMEOUT');
    } finally {
      process.env.GEMINI_TIMEOUT_MS = '2000';
    }
    assert.equal((await list(failureConversation, { token: failureToken })).data.data.items[0].status, 'failed');
  });

  await t.test('retry cùng câu hỏi và cùng model row, bỏ toàn bộ lượt failed khỏi context', async () => {
    const failure = (await list(failureConversation, { token: failureToken })).data.data.items.find((row) => row.errorCode === 'AI_GEMINI_UNAVAILABLE');
    code(await retry(failureConversation, failure.id, failureToken), 429, 'AI_RATE_LIMIT');
    await db.client.aiMessage.update({ where: { id: failure.id }, data: { createdAt: new Date(Date.now() - 6000) } });
    const previous = (await list(failureConversation, { token: failureToken })).data.data.items;
    const question = previous[previous.findIndex(({ id }) => id === failure.id) + 1].content;
    mocks.set(question, () => success('Đã trả lời', null));
    const retried = await retry(failureConversation, failure.id, failureToken);
    assert.equal(retried.status, 200, JSON.stringify(retried.data));
    assert.equal(retried.data.data.assistantMessage.id, failure.id);
    assert.equal(retried.data.data.assistantMessage.inputTokens, null);
    assert.equal(retried.data.data.assistantMessage.outputTokens, null);
    assert.deepEqual(payloads.at(-1).texts, [['user', question]]);
    assert.equal((await list(failureConversation, { token: failureToken })).data.data.total, previous.length);
    assert.equal((await send(failureConversation, 'Sau lỗi', randomUUID(), failureToken)).status, 201);
    assert.deepEqual(payloads.at(-1).texts, [['user', question], ['model', 'Đã trả lời'], ['user', 'Sau lỗi']]);
  });

  await t.test('pending bỏ lại được thu hồi và retry', async () => {
    const target = (await create({}, isolated)).id;
    await db.client.aiMessage.create({ data: { conversationId: target, role: 'user', content: 'Abandoned' } });
    const stale = await db.client.aiMessage.create({ data: {
      conversationId: target, role: 'model', model: firstModel, status: 'pending', createdAt: new Date(Date.now() - 90_000),
    } });
    const recovered = (await list(target, { token: isolated })).data.data.items[0];
    assert.equal(recovered.id, stale.id);
    assert.equal(recovered.status, 'failed');
    assert.equal(recovered.errorCode, 'AI_TURN_EXPIRED');
    assert.equal((await retry(target, stale.id, isolated)).status, 200);
  });

  await t.test('giới hạn ba lần retry rồi giữ trạng thái failed', async () => {
    const target = (await create({}, isolated)).id;
    mocks.set('retry cap', () => upstream(503));
    const failed = await send(target, 'retry cap', randomUUID(), isolated);
    code(failed, 503, 'AI_GEMINI_UNAVAILABLE');
    const { messageId } = failed.data.data;
    for (let count = 0; count < 3; count++) {
      await db.client.aiMessage.update({ where: { id: messageId }, data: { createdAt: new Date(Date.now() - 6000) } });
      code(await retry(target, messageId, isolated), 503, 'AI_GEMINI_UNAVAILABLE');
    }
    code(await retry(target, messageId, isolated), 409, 'AI_RETRY_NOT_AVAILABLE');
    const { items } = (await list(target, { token: isolated })).data.data;
    assert.equal(items.length, 2);
    assert.equal(items[0].errorCode, 'AI_GEMINI_UNAVAILABLE');
  });

  await t.test('giới hạn lượt gửi gần đây được chia sẻ giữa các hội thoại', async () => {
    const access = await register();
    const target = (await create({}, access)).id;
    const secondTarget = (await create({}, access)).id;
    for (let count = 0; count < 15; count++) {
      assert.equal((await send(target, `rate-${count}`, randomUUID(), access)).status, 201);
    }
    code(await send(secondTarget, 'rate-overflow', randomUUID(), access), 429, 'AI_RATE_LIMIT');
    assert.equal((await list(secondTarget, { token: access })).data.data.total, 0);
  });

  await t.test('token budget giữ nguyên lượt gần nhất và từ chối câu hỏi vượt budget', async () => {
    const target = (await create({}, isolated)).id;
    mocks.set('old', () => success('o'.repeat(200)));
    mocks.set('recent', () => success('answer'));
    assert.equal((await send(target, 'old', randomUUID(), isolated)).status, 201);
    assert.equal((await send(target, 'recent', randomUUID(), isolated)).status, 201);
    process.env.GEMINI_MAX_CONTEXT_TOKENS = '20';
    try {
      assert.equal((await send(target, 'now', randomUUID(), isolated)).status, 201);
      assert.deepEqual(payloads.at(-1).texts, [['user', 'recent'], ['model', 'answer'], ['user', 'now']]);
      code(await send(target, 'x'.repeat(21), randomUUID(), isolated), 422, 'AI_CONTEXT_LIMIT');
      assert.equal((await list(target, { token: isolated })).data.data.total, 8);
    } finally {
      process.env.GEMINI_MAX_CONTEXT_TOKENS = '32000';
    }
  });

  await t.test('lỗi lưu kết quả giữ câu hỏi và đánh dấu AI_DATABASE', async () => {
    const target = (await create({}, isolated)).id;
    await db.client.$executeRaw`
      CREATE FUNCTION ai_test_save_failure() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.content = 'simulate-commit-error' THEN RAISE EXCEPTION 'test fault'; END IF; RETURN NEW; END;
      $$
    `;
    await db.client.$executeRaw`
      CREATE TRIGGER ai_test_save_failure BEFORE UPDATE ON ai_messages FOR EACH ROW EXECUTE FUNCTION ai_test_save_failure()
    `;
    try {
      mocks.set('db error', () => success('simulate-commit-error'));
      code(await send(target, 'db error', randomUUID(), isolated), 503, 'AI_DATABASE');
      const rows = (await list(target, { token: isolated })).data.data.items;
      assert.deepEqual(rows.map(({ status }) => status), ['failed', 'completed']);
      assert.equal(rows[1].content, 'db error');
    } finally {
      await db.client.$executeRaw`DROP TRIGGER ai_test_save_failure ON ai_messages`;
      await db.client.$executeRaw`DROP FUNCTION ai_test_save_failure()`;
    }
  });

  await t.test('xóa trong khi Gemini đang chạy, cascade và bảo toàn attachment', async () => {
    const target = (await create({}, isolated)).id;
    const inflight = Promise.withResolvers();
    const started = Promise.withResolvers();
    mocks.set('delete myself', () => { started.resolve(); return inflight.promise; });
    const first = send(target, 'delete myself', randomUUID(), isolated);
    await Promise.race([started.promise, first.then((result) => assert.fail(JSON.stringify(result.data)))]);
    try {
      assert.equal((await api(`${root}/${target}`, { method: 'DELETE', token: isolated })).status, 200);
    } finally {
      inflight.resolve(success());
    }
    code(await first, 404, 'AI_NOT_FOUND');
    assert.equal(await db.client.aiMessage.count({ where: { conversationId: target } }), 0);
    const attachment = await db.client.aiAttachment.create({ data: {
      messageId: firstTurn.userMessage.id, objectKey: randomUUID(), fileName: 'test.png', mimeType: 'image/png', fileSize: 1n,
    } });
    code(await api(`${root}/${id}`, { method: 'DELETE' }), 409, 'AI_ATTACHMENTS_EXIST');
    assert.ok(await db.client.aiAttachment.findUnique({ where: { id: attachment.id } }));
    assert.equal((await api(`${root}/${second}`, { method: 'DELETE' })).status, 200);
    code(await list(second), 404, 'AI_NOT_FOUND');
  });
});
