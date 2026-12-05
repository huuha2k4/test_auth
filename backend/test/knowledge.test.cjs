const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { JwtService } = require('@nestjs/jwt');
const { PrismaService } = require('../dist/prisma/prisma.service');
const { prepareContent } = require('../dist/knowledge/tiptap');
const { startApi } = require('./http.cjs');

const plain = (text) => ({ type: 'text', text });
const paragraph = (...content) => ({ type: 'paragraph', content });
const doc = (...content) => ({ type: 'doc', content });
const vietnameseContent = doc(
  { type: 'heading', attrs: { level: 1 }, content: [plain('ĐỒ ÁN')] },
  paragraph(plain('Giữ  dấu  '), { type: 'hardBreak' }, plain('Tiếng Việt')),
  { type: 'codeBlock', attrs: { language: 'ts' }, content: [plain('  const x = 1;\n  x;')] },
  { type: 'table', content: [{ type: 'tableRow', content: [
    { type: 'tableHeader', attrs: { colspan: 1, rowspan: 1, colwidth: [200] }, content: [paragraph(plain('Tên'))] },
    { type: 'tableCell', content: [paragraph(plain('Điểm'))] },
  ] }] },
);

test('TipTap giữ văn bản Unicode, xuống dòng, ô bảng, thụt lề và liên kết an toàn', () => {
  assert.equal(prepareContent(vietnameseContent).contentText, 'ĐỒ ÁN\nGiữ  dấu  \nTiếng Việt\n  const x = 1;\n  x;\nTên\tĐiểm');
  assert.equal(prepareContent().contentText, '');
  const link = { ...plain('API'), marks: [{ type: 'link', attrs: { href: 'https://example.test', target: '_blank', rel: 'noopener noreferrer' } }] };
  assert.equal(prepareContent(doc(paragraph(link))).contentText, 'API');
});

test('TipTap từ chối node, mark, thuộc tính, cấu trúc, kích thước và độ sâu không hợp lệ', () => {
  const invalid = [
    paragraph(), doc({ type: 'image', attrs: { src: 'https://example.test/logo.png' } }), doc({ type: 'iframe' }),
    doc({ type: 'heading', attrs: { level: 4 } }), doc({ ...paragraph(), attrs: { onclick: 'test' } }),
    doc(paragraph({ ...plain('unsafe'), marks: [{ type: 'link', attrs: { href: 'java\tscript:bad' } }] })),
    doc(paragraph({ ...plain('unsafe'), marks: [{ type: 'link', attrs: { href: 'data:text/html,unsafe' } }] })),
    doc(paragraph({ ...plain('unsafe'), marks: [{ type: 'link', attrs: { href: '//example.test' } }] })),
    doc(paragraph({ ...plain('link'), marks: [{ type: 'link', attrs: { href: 'https://example.test', target: '_blank' } }] })),
    doc(paragraph(plain('A\u0000B'))), doc(paragraph(plain('\uD800'))), doc({ type: 'table' }), doc(paragraph(paragraph())),
    doc(Array.from({ length: 40 }).reduce((content) => ({ type: 'blockquote', content: [content] }), paragraph())),
    doc(...Array.from({ length: 20_001 }, () => ({ type: 'paragraph' }))),
  ];
  for (const content of invalid) assert.throws(() => prepareContent(content), { status: 400 });
  assert.throws(() => prepareContent(doc(paragraph(plain('ế'.repeat(350_000))))), { status: 413 });
});

const routes = [
  ['GET', '/folders'], ['GET', '/folders/tree'], ['GET', '/folders/:id'], ['GET', '/folders/:id/contents'],
  ['POST', '/folders'], ['PATCH', '/folders/reorder'], ['PATCH', '/folders/:id'], ['PATCH', '/folders/:id/move'], ['DELETE', '/folders/:id'],
  ['GET', '/documents'], ['GET', '/documents/favorites'], ['GET', '/documents/recent'], ['GET', '/documents/:id'],
  ['POST', '/documents'], ['PATCH', '/documents/reorder'], ['PATCH', '/documents/:id'], ['PATCH', '/documents/:id/move'],
  ['PATCH', '/documents/:id/favorite'], ['PATCH', '/documents/:id/viewed'], ['POST', '/documents/:id/duplicate'], ['DELETE', '/documents/:id'],
  ['GET', '/search?q=test'], ['GET', '/overview'],
];

test('Mọi route Knowledge yêu cầu JWT và từ chối token hết hạn', async (t) => {
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  const request = await startApi(t);
  const expired = new JwtService({ secret: process.env.JWT_SECRET }).sign({
    sub: randomUUID(), sid: randomUUID(), iss: 'hacore-auth', aud: 'hacore-auth-web',
  }, { expiresIn: -30 });
  const id = randomUUID();
  for (const [method, path] of routes) {
    const url = `/knowledge${path.replace(':id', id)}`;
    assert.equal((await request(url, { method })).status, 401, `${method} ${path}`);
    assert.equal((await request(url, { method, token: expired })).status, 401, `${method} ${path} expired`);
  }
});

test('Knowledge API trên database kiểm thử', { skip: !process.env.KNOWLEDGE_TEST_DATABASE_URL }, async (t) => {
  process.env.DATABASE_URL = process.env.KNOWLEDGE_TEST_DATABASE_URL;
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  const request = await startApi(t);
  const db = new PrismaService();
  const userIds = [];
  t.after(async () => {
    try {
      for (const userId of userIds) {
        await db.client.knowledgeDocument.deleteMany({ where: { userId } });
        for (;;) {
          const result = await db.client.$executeRaw`DELETE FROM knowledge_folders f WHERE f.user_id = ${userId}::uuid
            AND NOT EXISTS (SELECT 1 FROM knowledge_folders child WHERE child.user_id = f.user_id AND child.parent_id = f.id)`;
          if (!result) break;
        }
        await db.client.user.delete({ where: { id: userId } });
      }
    } finally { await db.onModuleDestroy(); }
  });

  async function account() {
    const email = `${randomUUID()}@example.test`;
    const password = 'My-knowledge-test-password';
    const registered = await request('/auth/register', { method: 'POST', body: { fullName: 'Knowledge Test', email, password, confirmPassword: password } });
    assert.equal(registered.status, 201);
    const login = await request('/auth/login', { method: 'POST', body: { email, password } });
    assert.equal(login.status, 200);
    const { user, accessToken } = login.data.data;
    userIds.push(user.id);
    return { id: user.id, token: accessToken };
  }
  const [{ id: ownerId, token: owner }, { token: other }] = await Promise.all([account(), account()]);
  const call = (method, path, body, token = owner) => request(`/knowledge${path}`, { method, body, token });
  async function expect(status, method, path, body, token) {
    const response = await call(method, path, body, token);
    assert.equal(response.status, status, `${method} ${path} ${JSON.stringify(response.data?.error)}`);
    return response.data.data;
  }

  let root, child, branch, foreignFolder, document, copy, foreignDocument;
  await t.test('thư mục, thống kê, cây đa cấp và phân trang', async () => {
    await expect(400, 'POST', '/folders', {});
    await expect(400, 'POST', '/folders', { name: '   ' });
    root = await expect(201, 'POST', '/folders', { name: '  Thư mục gốc  ' });
    assert.equal(root.name, 'Thư mục gốc');
    assert.equal(root.color, '#6366F1');
    child = await expect(201, 'POST', '/folders', { name: 'Con', parentId: root.id });
    branch = await expect(201, 'POST', '/folders', { name: 'Cháu', parentId: child.id });
    assert.equal((await expect(200, 'GET', '/folders/tree'))[0].children[0].children[0].id, branch.id);
    const renamed = await expect(200, 'PATCH', `/folders/${child.id}`, { name: 'Tên mới', color: null, description: ' Mô tả ' });
    assert.equal(renamed.name, 'Tên mới');
    assert.equal(renamed.description, 'Mô tả');
    assert.equal(renamed.color, null);
    const page = await expect(200, 'GET', '/folders?page=2&limit=1');
    assert.equal(page.total, 3);
    assert.equal(page.items.length, 1);
    assert.equal((await expect(200, 'GET', `/folders/${root.id}`))._count.children, 1);
    await expect(400, 'GET', '/folders?limit=101');
    await expect(400, 'GET', '/folders/not-a-uuid');
  });

  await t.test('di chuyển, sắp xếp, chiều sâu, xóa và hai thao tác song song', async () => {
    await expect(409, 'PATCH', `/folders/${root.id}/move`, { parentId: root.id });
    await expect(409, 'PATCH', `/folders/${root.id}/move`, { parentId: branch.id });
    await expect(409, 'DELETE', `/folders/${root.id}`);
    await expect(200, 'PATCH', `/folders/${branch.id}/move`, { parentId: null });
    await expect(200, 'PATCH', '/folders/reorder', { parentId: null, ids: [branch.id, root.id] });
    assert.equal((await expect(200, 'GET', '/folders?parentId=root')).items[0].id, branch.id);
    const moves = await Promise.all([
      call('PATCH', `/folders/${root.id}/move`, { parentId: branch.id }),
      call('PATCH', `/folders/${branch.id}/move`, { parentId: root.id }),
    ]);
    assert.deepEqual(moves.map(({ status }) => status).sort(), [200, 409]);
    await expect(200, 'PATCH', `/folders/${root.id}/move`, { parentId: null });
    await expect(200, 'PATCH', `/folders/${branch.id}/move`, { parentId: null });
    let parentId = branch.id;
    for (let depth = 2; depth <= 10; depth++) parentId = (await expect(201, 'POST', '/folders', { name: `Cấp ${depth}`, parentId })).id;
    await expect(409, 'POST', '/folders', { name: 'Quá sâu', parentId });
    await expect(409, 'PATCH', `/folders/${branch.id}/move`, { parentId: root.id });
    await expect(200, 'DELETE', `/folders/${parentId}`);
    foreignFolder = await expect(201, 'POST', '/folders', { name: 'Thư mục người khác' }, other);
  });

  await t.test('CRUD tài liệu, autosave đồng thời và dữ liệu văn bản trong PostgreSQL', async () => {
    document = await expect(201, 'POST', '/documents', { title: 'Tài liệu kiểm thử' });
    assert.equal(document.folderId, null);
    assert.equal('content' in document, false);
    const detail = await expect(200, 'GET', `/documents/${document.id}`);
    assert.equal(detail.content.type, 'doc');
    assert.equal(detail.lastViewedAt, null);
    await expect(400, 'PATCH', `/documents/${document.id}`, { title: 'Thiếu phiên bản' });
    const saved = await expect(200, 'PATCH', `/documents/${document.id}`, { content: vietnameseContent, version: detail.version });
    const row = await db.client.knowledgeDocument.findUnique({ where: { id: document.id, userId: ownerId }, select: { contentText: true } });
    assert.equal(row.contentText, prepareContent(vietnameseContent).contentText);
    const updates = await Promise.all([
      call('PATCH', `/documents/${document.id}`, { title: 'Bản chỉnh sửa 1', version: saved.version }),
      call('PATCH', `/documents/${document.id}`, { title: 'Bản chỉnh sửa 2', version: saved.version }),
    ]);
    assert.deepEqual(updates.map(({ status }) => status).sort(), [200, 409]);
    assert.deepEqual((await expect(200, 'GET', `/documents/${document.id}`)).content, vietnameseContent);
    await expect(200, 'PATCH', `/documents/${document.id}/move`, { folderId: child.id });
    copy = await expect(201, 'POST', `/documents/${document.id}/duplicate`);
    assert.notEqual(copy.id, document.id);
    assert.equal(copy.folderId, child.id);
    assert.deepEqual((await expect(200, 'GET', `/documents/${copy.id}`)).content, vietnameseContent);
    await expect(200, 'PATCH', '/documents/reorder', { folderId: child.id, ids: [copy.id, document.id] });
    const listing = await expect(200, 'GET', `/folders/${child.id}/contents?limit=1`);
    assert.equal(listing.documents.items[0].id, copy.id);
    assert.equal(listing.folder._count.documents, 2);
    assert.equal('content' in listing.documents.items[0], false);
    await expect(409, 'DELETE', `/folders/${child.id}`);
    await expect(200, 'PATCH', `/documents/${copy.id}/move`, { folderId: null });
    assert.equal((await expect(200, 'GET', '/documents?folderId=root')).items[0].id, copy.id);
  });

  await t.test('yêu thích, lượt xem, tìm kiếm Unicode, xếp hạng, tổng quan và xóa', async () => {
    const favorited = await expect(200, 'PATCH', `/documents/${document.id}/favorite`, { isFavorite: true });
    const same = await expect(200, 'PATCH', `/documents/${document.id}/favorite`, { isFavorite: true });
    assert.equal(favorited.updatedAt, same.updatedAt);
    assert.equal((await expect(200, 'GET', '/documents/favorites')).items[0].id, document.id);
    await expect(200, 'GET', `/documents/${document.id}`);
    assert.equal((await expect(200, 'GET', '/documents/recent')).total, 0);
    const viewed = await expect(200, 'PATCH', `/documents/${document.id}/viewed`);
    assert.ok(viewed.lastViewedAt);
    assert.equal((await expect(200, 'GET', '/documents/recent')).items[0].id, document.id);
    const titleHit = await expect(201, 'POST', '/documents', { title: 'Đồ án nhập môn' });
    const folderHit = await expect(201, 'POST', '/folders', { name: 'Thư mục ĐỒ ÁN' });
    const search = (q, qs = '') => expect(200, 'GET', `/search?q=${encodeURIComponent(q)}${qs}`);
    const results = await search('đồ án');
    assert.equal(results.total, 4);
    assert.deepEqual(new Set(results.items.slice(0, 2).map((item) => item.id)), new Set([titleHit.id, folderHit.id]));
    assert.match(results.items[2].preview, /ĐỒ ÁN/);
    assert.equal((await search('TIẾNG VIỆT', '&page=2&limit=1')).items.length, 1);
    assert.deepEqual((await search('đồ án', '&page=100')).items, []);
    assert.equal((await search("%' OR 1=1 --_")).total, 0);
    assert.equal((await search('%')).total, 0);
    const overview = await expect(200, 'GET', '/overview');
    assert.equal(overview.documentCount, 3);
    assert.equal(overview.favoriteCount, 1);
    assert.equal(overview.recentlyViewed[0].id, document.id);
    assert.ok(overview.recentlyUpdated.every((item) => !('content' in item)));
    await expect(200, 'DELETE', `/documents/${titleHit.id}`);
    await expect(404, 'GET', `/documents/${titleHit.id}`);
  });

  await t.test('cách ly chủ sở hữu, payload nguy hiểm và giới hạn HTTP', async () => {
    foreignDocument = await expect(201, 'POST', '/documents', { title: 'Bí mật người khác' }, other);
    const folderPath = `/folders/${foreignFolder.id}`;
    const documentPath = `/documents/${foreignDocument.id}`;
    for (const [method, path, body] of [
      ['GET', folderPath], ['GET', `${folderPath}/contents`], ['PATCH', folderPath, { name: 'Đổi tên' }], ['DELETE', folderPath],
      ['PATCH', `${folderPath}/move`, { parentId: null }], ['GET', `/folders?parentId=${foreignFolder.id}`],
      ['POST', '/folders', { name: 'Sai chủ', parentId: foreignFolder.id }], ['PATCH', `/folders/${child.id}/move`, { parentId: foreignFolder.id }],
      ['PATCH', '/folders/reorder', { parentId: null, ids: [foreignFolder.id] }],
      ['GET', documentPath], ['PATCH', documentPath, { title: 'Chỉnh sửa', version: foreignDocument.version }], ['DELETE', documentPath],
      ['POST', `${documentPath}/duplicate`], ['PATCH', `${documentPath}/viewed`], ['PATCH', `${documentPath}/favorite`, { isFavorite: true }],
      ['PATCH', `${documentPath}/move`, { folderId: null }], ['PATCH', `/documents/${document.id}/move`, { folderId: foreignFolder.id }],
      ['POST', '/documents', { title: 'Sai chủ', folderId: foreignFolder.id }], ['PATCH', '/documents/reorder', { folderId: null, ids: [foreignDocument.id] }],
    ]) await expect(404, method, path, body);
    assert.equal((await expect(200, 'GET', `/search?q=${encodeURIComponent('Bí mật người khác')}`)).total, 0);
    await expect(400, 'POST', '/documents', { title: 'Bad', userId: randomUUID() });
    await expect(400, 'POST', '/documents', { title: 'Bad', content_text: 'Forged' });
    await expect(400, 'POST', '/documents', { title: 'Bad', content: doc({ type: 'script' }) });
    await expect(400, 'POST', '/documents', { title: 'Bad', content: doc(paragraph({ ...plain('x'), marks: [{ type: 'link', attrs: { href: 'javascript:bad' } }] })) });
    await expect(400, 'POST', '/documents', { title: 'Deep', content: Array.from({ length: 100 }).reduce((nested) => ({ nested }), {}) });
    await expect(413, 'POST', '/documents', { title: 'Large content', content: doc(paragraph(plain('x'.repeat(1_060_000)))) });
    await expect(413, 'POST', '/documents', { title: 'Large HTTP request', content: doc(paragraph(plain('x'.repeat(1_200_000)))) });
    const medium = await expect(201, 'POST', '/documents', { title: 'Above default Express limit', content: doc(paragraph(plain('x'.repeat(120_000)))) });
    assert.equal((await expect(200, 'GET', `/documents/${medium.id}`)).content.content[0].content[0].text.length, 120_000);
  });

  async function editTimestamp(id, client = db.client) {
    const [row] = await client.$queryRaw`SELECT updated_at::text AS timestamp FROM knowledge_documents
      WHERE id = ${id}::uuid AND user_id = ${ownerId}::uuid`;
    return row.timestamp;
  }

  async function assertEditedAfter(id, previous, client = db.client) {
    const [row] = await client.$queryRaw`SELECT updated_at > ${previous}::timestamptz AS advanced FROM knowledge_documents
      WHERE id = ${id}::uuid AND user_id = ${ownerId}::uuid`;
    assert.equal(row.advanced, true);
  }

  await t.test('updated_at chỉ tăng khi tiêu đề hoặc JSONB thực sự thay đổi', async () => {
    const initialContent = doc(paragraph(plain('Nội dung gốc')));
    const saved = await expect(201, 'POST', '/documents', { title: 'Tiêu đề gốc', content: initialContent });
    const path = `/documents/${saved.id}`;
    const originalTime = await editTimestamp(saved.id);
    const unchanged = await expect(200, 'PATCH', path, {
      title: '  Tiêu đề gốc  ', version: saved.version,
      content: { content: [{ content: [{ text: 'Nội dung gốc', type: 'text' }], type: 'paragraph' }], type: 'doc' },
    });
    assert.equal(unchanged.version, saved.version);
    assert.equal(await editTimestamp(saved.id), originalTime);

    const renamed = await expect(200, 'PATCH', path, { title: 'Tiêu đề mới', version: unchanged.version });
    assert.notEqual(renamed.version, unchanged.version);
    await assertEditedAfter(saved.id, originalTime);
    const renamedTime = await editTimestamp(saved.id);
    const revised = await expect(200, 'PATCH', path, { content: doc(paragraph(plain('Nội dung mới'))), version: renamed.version });
    assert.notEqual(revised.version, renamed.version);
    await assertEditedAfter(saved.id, renamedTime);

    await db.client.$transaction(async (tx) => {
      const before = await editTimestamp(saved.id, tx);
      await tx.$executeRaw`UPDATE knowledge_documents SET updated_at = '2000-01-01'::timestamptz
        WHERE id = ${saved.id}::uuid AND user_id = ${ownerId}::uuid`;
      assert.equal(await editTimestamp(saved.id, tx), before);
      await tx.$executeRaw`UPDATE knowledge_documents SET title = 'Sửa lần một trong transaction'
        WHERE id = ${saved.id}::uuid AND user_id = ${ownerId}::uuid`;
      await assertEditedAfter(saved.id, before, tx);
      const firstEdit = await editTimestamp(saved.id, tx);
      await tx.$executeRaw`UPDATE knowledge_documents SET title = 'Sửa lần hai trong transaction'
        WHERE id = ${saved.id}::uuid AND user_id = ${ownerId}::uuid`;
      await assertEditedAfter(saved.id, firstEdit, tx);
    });
  });

  await t.test('xem, yêu thích, di chuyển và sắp xếp giữ nguyên updated_at và thứ hạng mới chỉnh sửa', async () => {
    const folder = await expect(201, 'POST', '/folders', { name: 'Thư mục kiểm tra updated_at' });
    const item = await expect(201, 'POST', '/documents', { title: 'Mốc thời gian metadata' });
    const newer = await expect(201, 'POST', '/documents', { title: 'Tài liệu mới hơn', folderId: folder.id });
    const itemPath = `/documents/${item.id}`;
    const itemTime = await editTimestamp(item.id);
    const newerTime = await editTimestamp(newer.id);
    assert.equal((await expect(200, 'GET', itemPath)).lastViewedAt, null);
    assert.equal(await editTimestamp(item.id), itemTime);
    assert.ok((await expect(200, 'PATCH', `${itemPath}/viewed`)).lastViewedAt);
    assert.equal(await editTimestamp(item.id), itemTime);
    for (const isFavorite of [true, true, false]) {
      assert.equal((await expect(200, 'PATCH', `${itemPath}/favorite`, { isFavorite })).isFavorite, isFavorite);
      assert.equal(await editTimestamp(item.id), itemTime);
    }
    assert.equal((await expect(200, 'PATCH', `${itemPath}/move`, { folderId: folder.id })).folderId, folder.id);
    assert.equal(await editTimestamp(item.id), itemTime);
    const reordered = await expect(200, 'PATCH', '/documents/reorder', { folderId: folder.id, ids: [item.id, newer.id] });
    assert.deepEqual(reordered, [{ id: item.id, sortOrder: 0 }, { id: newer.id, sortOrder: 1 }]);
    assert.equal(await editTimestamp(item.id), itemTime);
    assert.equal(await editTimestamp(newer.id), newerTime);
    assert.equal((await expect(200, 'GET', itemPath)).version, item.version);
    const { recentlyUpdated } = await expect(200, 'GET', '/overview');
    const relevant = recentlyUpdated.filter(({ id }) => id === item.id || id === newer.id);
    assert.deepEqual(relevant.map(({ id }) => id), [newer.id, item.id]);
  });

  await t.test('autosave đồng thời với metadata vẫn phát hiện phiên bản cũ', async () => {
    const item = await expect(201, 'POST', '/documents', { title: 'Autosave và metadata' });
    const path = `/documents/${item.id}`;
    const [view, favorite, ...edits] = await Promise.all([
      call('PATCH', `${path}/viewed`),
      call('PATCH', `${path}/favorite`, { isFavorite: true }),
      call('PATCH', path, { content: doc(paragraph(plain('Phiên A'))), version: item.version }),
      call('PATCH', path, { content: doc(paragraph(plain('Phiên B'))), version: item.version }),
    ]);
    assert.equal(view.status, 200);
    assert.equal(favorite.status, 200);
    assert.deepEqual(edits.map(({ status }) => status).sort(), [200, 409]);
    const winner = edits.find(({ status }) => status === 200).data.data;
    const live = await expect(200, 'GET', path);
    assert.equal(live.version, winner.version);
    assert.equal(live.updatedAt, winner.updatedAt);
    assert.equal(live.isFavorite, true);
    assert.ok(live.lastViewedAt);
    assert.notEqual(live.version, item.version);
    await expect(409, 'PATCH', path, { title: 'Phiên cũ', version: item.version });
    const next = await expect(200, 'PATCH', path, { title: 'Phiên mới', version: live.version });
    assert.notEqual(next.version, live.version);
  });
});
