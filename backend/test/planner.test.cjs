const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { performance } = require('node:perf_hooks');
const { startApi } = require('./http.cjs');
const { NestFactory } = require('@nestjs/core');
const { AppModule } = require('../dist/app.module.js');
const { PrismaService } = require('../dist/prisma/prisma.service.js');
const { RecurrencesRepository } = require('../dist/planner/recurrences.repository.js');
const { RemindersRepository } = require('../dist/planner/reminders.repository.js');
const { RecurrencesService } = require('../dist/planner/recurrences.service.js');
const { RemindersService } = require('../dist/planner/reminders.service.js');
const { PlannerScheduler } = require('../dist/planner/planner.scheduler.js');
const { addDays, localDate } = require('../dist/planner/planner-calendar.js');

const dbUrl = process.env.PLANNER_TEST_DATABASE_URL;

test('Planner từ chối xác thực thiếu hoặc sai và cho phép CORS PUT', async (t) => {
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  process.env.FRONTEND_URL = 'http://localhost:5173';
  process.env.PLANNER_SCHEDULER_ENABLED = 'false';
  const api = await startApi(t);
  for (const token of [undefined, 'not-a-jwt']) {
    assert.equal((await api('/planner/today', { token })).status, 401);
    assert.equal((await api('/planner/tasks/reorder', { token, method: 'PATCH', body: {} })).status, 401);
  }
  const preflight = await api('/planner/daily-plans/2027-01-01', {
    method: 'OPTIONS',
    headers: { 'Access-Control-Request-Method': 'PUT', 'Access-Control-Request-Headers': 'authorization,content-type' },
  });
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers.get('access-control-allow-methods'), /\bPUT\b/);
});

test('Planner REST và scheduler trên PostgreSQL cô lập', { skip: !dbUrl }, async (t) => {
  const { hostname } = new URL(dbUrl);
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(hostname) ||
    (dbUrl !== process.env.DATABASE_URL && dbUrl !== process.env.DIRECT_URL),
  'PLANNER_TEST_DATABASE_URL phải là PostgreSQL local hoặc branch test riêng.');
  process.env.DATABASE_URL = dbUrl;
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  const api = await startApi(t);
  const databases = [new PrismaService(), new PrismaService()];
  const [db] = databases;
  const emails = [];
  t.after(async () => {
    try {
      await db.client.user.deleteMany({ where: { email: { in: emails } } });
    } finally {
      await Promise.all(databases.map((item) => item.onModuleDestroy()));
    }
  });

  async function account() {
    const email = `planner-qa-${randomUUID()}@example.com`;
    const password = randomBytes(24).toString('hex');
    emails.push(email);
    const registered = await api('/auth/register', {
      method: 'POST', body: { fullName: 'Planner QA', email, password, confirmPassword: password },
    });
    assert.equal(registered.status, 201);
    const login = await api('/auth/login', { method: 'POST', body: { email, password } });
    assert.equal(login.status, 200);
    return login.data.data;
  }

  const [owner, other] = await Promise.all([account(), account()]);
  const call = async (status, method, path, body, token = owner.accessToken) => {
    const response = await api(`/planner${path}`, { method, body, token });
    assert.equal(response.status, status, `${method} ${path}: ${JSON.stringify(response.data)}`);
    assert.equal(response.data.success, status < 400);
    return response.data.data;
  };
  const create = (title, plannedDate, extra = {}, token) =>
    call(201, 'POST', '/tasks', { title, plannedDate, ...extra }, token);
  const day = '2027-01-01';

  await t.test('CRUD, tìm kiếm, quyền sở hữu, phân loại và checklist', async () => {
    await call(400, 'POST', '/tasks', {});
    await call(400, 'POST', '/tasks', { title: '   ' });
    await call(400, 'POST', '/tasks', { title: 'Sai ngày', plannedDate: '2027-02-29' });
    await call(400, 'POST', '/tasks', { title: 'Sai giờ', startTime: '17:00', endTime: '16:00' });
    await call(400, 'POST', '/tasks', { title: 'Không offset', dueAt: '2027-01-01T07:00' });
    await call(400, 'POST', '/tasks', { title: 'Gán chủ sở hữu', userId: other.user.id });
    await call(413, 'POST', '/tasks', { title: 'x'.repeat(70_000) });
    await call(400, 'GET', '/tasks?from=2026-01-01&to=2027-01-02');
    await call(400, 'GET', '/tasks?from=2026-01-01');
    await call(400, 'GET', '/today?timezone=Not/A_Zone');
    await call(400, 'GET', '/tasks/invalid-uuid');
    await call(400, 'POST', '/categories', { name: 'Sai màu', color: 'red' });
    await call(400, 'POST', '/categories', { name: 'Sai icon', icon: '<svg>' });
    const category = await call(201, 'POST', '/categories', { name: ' Việc nhà ', color: '#AABBCC', icon: 'house' });
    const category2 = await call(201, 'POST', '/categories', { name: 'Cá nhân' });
    const foreign = await call(201, 'POST', '/categories', { name: 'Việc nhà' }, other.accessToken);
    await call(409, 'POST', '/categories', { name: 'VIỆC NHÀ' });
    await call(404, 'PATCH', `/categories/${foreign.id}`, { name: 'Khác' });
    await call(404, 'POST', '/tasks', { title: 'Gán nhầm', categoryId: foreign.id });
    await call(404, 'PATCH', '/categories/reorder', { ids: [category.id, foreign.id] });
    await call(200, 'PATCH', '/categories/reorder', { ids: [category2.id, category.id] });
    assert.equal((await call(200, 'GET', '/categories'))[0].id, category2.id);
    assert.equal((await call(200, 'PATCH', `/categories/${category.id}`, { name: 'Nhà', icon: null })).icon, null);

    const a = await create('  Dọn 100%  ', day, { categoryId: category.id, startTime: '09:00', endTime: '10:00' });
    const b = await create('Mua đồ', day);
    const hidden = await create('Việc riêng', day, {}, other.accessToken);
    assert.equal(a.title, 'Dọn 100%');
    assert.equal(a.category.color, '#aabbcc');
    assert.equal(a.startTime, '09:00:00');
    assert.equal('userId' in a, false);
    assert.equal((await call(200, 'GET', '/tasks?q=%25')).items[0].id, a.id);
    assert.equal((await call(200, 'GET', '/tasks?limit=1')).hasMore, true);
    await call(404, 'GET', `/tasks/${a.id}`, undefined, other.accessToken);
    await call(404, 'PATCH', `/tasks/${hidden.id}`, { title: 'sai' });
    await call(404, 'DELETE', `/tasks/${hidden.id}`);
    await call(404, 'PATCH', `/tasks/${a.id}`, { categoryId: foreign.id });
    await call(400, 'PATCH', `/tasks/${a.id}`, { startTime: '10:01' });
    assert.equal((await call(200, 'PATCH', `/tasks/${a.id}`, { priority: 'URGENT', description: 'Ghi chú' })).priority, 'URGENT');
    const done = await call(200, 'PATCH', `/tasks/${a.id}/status`, { status: 'DONE' });
    assert.ok(done.completedAt);
    assert.equal((await call(200, 'PATCH', `/tasks/${a.id}/status`, { status: 'DONE' })).completedAt, done.completedAt);
    assert.equal((await call(200, 'PATCH', `/tasks/${a.id}/status`, { status: 'TODO' })).completedAt, null);
    await call(404, 'PATCH', '/tasks/reorder', { plannedDate: day, ids: [b.id, hidden.id] });
    await call(400, 'PATCH', '/tasks/reorder', { plannedDate: day, ids: [b.id, b.id.toUpperCase()] });
    await call(200, 'PATCH', '/tasks/reorder', { plannedDate: day, ids: [b.id, a.id] });
    assert.deepEqual((await call(200, 'GET', `/day?date=${day}`)).tasks.map(({ id }) => id), [b.id, a.id]);

    const first = await call(201, 'POST', `/tasks/${a.id}/subtasks`, { title: 'Lau nhà' });
    const second = await call(201, 'POST', `/tasks/${a.id}/subtasks`, { title: 'Quét sân' });
    await call(404, 'GET', `/tasks/${a.id}/subtasks`, undefined, other.accessToken);
    await call(404, 'PATCH', `/subtasks/${first.id}`, { isCompleted: true }, other.accessToken);
    await call(404, 'PATCH', `/tasks/${b.id}/subtasks/reorder`, { ids: [first.id] });
    await call(200, 'PATCH', `/tasks/${a.id}/subtasks/reorder`, { ids: [second.id, first.id] });
    assert.ok((await call(200, 'PATCH', `/subtasks/${first.id}`, { isCompleted: true, title: 'Lau sàn' })).completedAt);
    const checklist = await call(200, 'GET', `/tasks/${a.id}/subtasks`);
    assert.equal(checklist.items[0].id, second.id);
    assert.equal(checklist.progress.completionRate, 50);
    assert.equal((await call(200, 'GET', `/tasks/${a.id}`)).status, 'TODO');

    const copy = await call(201, 'POST', `/tasks/${a.id}/duplicate`, { plannedDate: '2027-01-03' });
    assert.equal(copy.categoryId, category.id);
    assert.equal(copy.description, 'Ghi chú');
    assert.equal(copy.status, 'TODO');
    assert.deepEqual(copy.checklist, { total: 2, done: 0, completionRate: 0 });
    assert.deepEqual((await call(200, 'GET', `/tasks/${copy.id}/subtasks`)).items.map(({ title }) => title), ['Quét sân', 'Lau sàn']);
    assert.equal((await call(200, 'PATCH', `/subtasks/${first.id}`, { isCompleted: false })).completedAt, null);
    await call(200, 'DELETE', `/subtasks/${second.id}`);
    assert.equal((await call(200, 'GET', `/tasks/${a.id}`)).checklist.total, 1);
    assert.equal((await call(200, 'PATCH', `/tasks/${b.id}/move`, { plannedDate: '2027-01-02' })).plannedDate, '2027-01-02');
    assert.equal((await call(200, 'GET', '/categories/statistics')).find((row) => row.categoryId === category.id).progress.total, 2);
    await call(200, 'DELETE', `/categories/${category.id}`);
    assert.equal((await call(200, 'GET', `/tasks/${a.id}`)).categoryId, null);
    assert.equal((await call(200, 'GET', `/tasks/${copy.id}`)).category, null);
    for (const task of [a, b, copy]) await call(200, 'DELETE', `/tasks/${task.id}`);
    await call(404, 'GET', `/tasks/${copy.id}`);
  });

  await t.test('Kế hoạch, upsert đồng thời, deadline và tiến độ có trọng số', async () => {
    const empty = await call(200, 'GET', `/day?date=${day}`);
    assert.equal(empty.progress.completionRate, null);
    await call(400, 'PUT', '/daily-plans/2027-02-29', { mainFocus: 'Sai' });
    const metadata = await Promise.all([
      call(200, 'PUT', `/daily-plans/${day}`, { mainFocus: 'Đọc sách' }),
      call(200, 'PUT', `/daily-plans/${day}`, { dailyNote: 'Tập trung' }),
    ]);
    assert.equal(metadata[0].id, metadata[1].id);
    await call(200, 'PUT', `/daily-plans/${day}`, { reflection: 'Đã đọc' });
    const updated = await call(200, 'GET', `/day?date=${day}`);
    assert.deepEqual([updated.mainFocus, updated.dailyNote, updated.reflection], ['Đọc sách', 'Tập trung', 'Đã đọc']);
    assert.equal((await call(200, 'GET', `/day?date=${day}`, undefined, other.accessToken)).mainFocus, null);
    await create('Đã xong', day, { status: 'DONE', dueAt: '2000-01-01T08:00:00+07:00' });
    await create('Đã hủy', day, { status: 'CANCELLED', dueAt: '2000-01-01T08:00:00+07:00' });
    await create('Đang làm', '2026-12-31', { status: 'IN_PROGRESS', dueAt: '2000-01-01T08:00:00+07:00' });
    await create('Chưa làm', '2026-12-31');
    const complete = await call(200, 'GET', `/day?date=${day}`);
    assert.equal(complete.progress.completionRate, 100);
    assert.equal(complete.progress.overdue, 0);
    assert.equal(complete.progress.cancelled, 1);
    assert.equal((await call(200, 'GET', '/day?date=2026-12-31')).progress.completionRate, 0);
    const weekly = await call(200, 'GET', `/week?date=${day}`);
    assert.equal(weekly.days.length, 7);
    assert.deepEqual([weekly.from, weekly.to], ['2026-12-28', '2027-01-03']);
    assert.equal(weekly.progress.completionRate, 33.33);
    assert.equal(weekly.progress.overdue, 1);
    assert.equal((await call(200, 'GET', '/week?date=2027-04-30')).to, '2027-05-02');
    const month = await call(200, 'GET', '/month?year=2027&month=1&includeAdjacent=true');
    assert.equal(month.days[0].date, '2026-12-28');
    assert.equal(month.days[0].inMonth, false);
    assert.equal(month.progress.completionRate, 100);
    const summary = month.days.find((item) => item.date === day).tasks[0];
    assert.equal('description' in summary, false);
    assert.equal('checklist' in summary, false);
    assert.equal((await call(200, 'GET', '/month?year=2028&month=2')).days.length, 29);
    const stats = await call(200, 'GET', '/statistics?from=2026-12-31&to=2027-01-01');
    assert.equal(stats.progress.completionRate, 33.33);
    assert.equal(stats.byCategory[0].categoryId, null);
    assert.equal(stats.progress.inProgress, 1);
    const overdue = await call(200, 'GET', '/tasks?overdue=true');
    assert.equal(overdue.items.length, 1);
    assert.equal(overdue.items[0].dueAt, '2000-01-01T01:00:00.000Z');
    const quick = await call(201, 'POST', '/tasks?timezone=UTC', { title: 'Thêm nhanh' });
    assert.equal(quick.plannedDate, localDate(new Date(), 'UTC'));
    assert.ok((await call(200, 'GET', '/today?timezone=UTC')).tasks.some((task) => task.id === quick.id));
  });

  await t.test('Lịch lặp catch-up, giới hạn batch, tạm dừng, restart và hai worker', async () => {
    const worker = (connection) => new PlannerScheduler(
      new RecurrencesService(new RecurrencesRepository(connection)),
      new RemindersService(new RemindersRepository(connection)),
    );
    const seed = await create('Lịch lặp', '2031-01-01', { dueAt: '2031-01-01T09:00:00+07:00' });
    await call(201, 'POST', `/tasks/${seed.id}/subtasks`, { title: 'Bước 1' });
    const rule = await call(201, 'POST', '/recurrences', { taskId: seed.id, frequency: 'DAILY', endDate: '2031-01-15' });
    assert.equal(rule.nextRunAt, '2031-01-01T17:00:00.000Z');
    await call(409, 'POST', '/recurrences', { taskId: seed.id, frequency: 'DAILY' });
    await call(404, 'POST', '/recurrences', { taskId: seed.id, frequency: 'DAILY' }, other.accessToken);
    await call(404, 'PATCH', `/recurrences/${rule.id}`, { isActive: false }, other.accessToken);
    await call(404, 'GET', `/recurrences/${rule.id}`, undefined, other.accessToken);
    await call(200, 'PATCH', `/recurrences/${rule.id}`, { isActive: false });
    const cutoff = new Date('2031-02-01T01:00:00Z');
    const occurrences = async () => (await call(200, 'GET', '/tasks?from=2031-01-01&to=2031-02-01'))
      .items.filter((task) => task.recurrenceId === rule.id);
    const firstWorker = worker(db);
    await firstWorker.runOnce(cutoff);
    assert.equal((await occurrences()).length, 0);
    await call(200, 'PATCH', `/recurrences/${rule.id}`, { isActive: true });
    await firstWorker.runOnce(cutoff);
    const initial = await occurrences();
    assert.equal(initial.length, 10);
    assert.deepEqual(initial[0].checklist, { total: 1, done: 0, completionRate: 0 });
    assert.equal(initial[0].dueAt, '2031-01-02T02:00:00.000Z');
    assert.equal((await call(200, 'GET', `/recurrences/${rule.id}`)).anchorDate, '2031-01-01');
    const historical = await call(200, 'PATCH', `/tasks/${initial[0].id}/status`, { status: 'DONE' });
    await firstWorker.onModuleDestroy();
    const [restart, peer] = databases.map(worker);
    await Promise.all([restart.runOnce(cutoff), peer.runOnce(cutoff)]);
    const all = await occurrences();
    assert.equal(all.length, 14);
    assert.equal(new Set(all.map((task) => task.occurrenceDate)).size, all.length);
    assert.equal(all.at(-1).occurrenceDate, '2031-01-15');
    assert.equal(all[0].completedAt, historical.completedAt);
    assert.equal((await call(200, 'GET', `/recurrences/${rule.id}`)).nextRunAt, null);
    const edited = await call(200, 'PATCH', `/recurrences/${rule.id}`, { frequency: 'WEEKLY', daysOfWeek: [1, 5] });
    assert.deepEqual(edited.daysOfWeek, [1, 5]);
    await call(200, 'DELETE', `/recurrences/${rule.id}`);
    assert.equal((await call(200, 'GET', `/tasks/${historical.id}`)).completedAt, historical.completedAt);
  });

  await t.test('Nhắc nhở IN_APP, hai worker, xung đột hoàn thành và trạng thái lỗi', async () => {
    const task = await create('Nhắc nhở', day);
    const closing = await create('Sắp hoàn thành', day);
    const future = new Date(Date.now() + 60_000).toISOString();
    const cutoff = new Date(Date.now() + 120_000);
    const reminder = await call(201, 'POST', '/reminders', { taskId: task.id, remindAt: future });
    await call(409, 'POST', '/reminders', { taskId: task.id, remindAt: future });
    await call(400, 'POST', '/reminders', { taskId: task.id, remindAt: future, channel: 'EMAIL' });
    await call(404, 'POST', '/reminders', { taskId: task.id, remindAt: future }, other.accessToken);
    await call(404, 'PATCH', `/reminders/${reminder.id}`, { remindAt: future }, other.accessToken);
    await call(404, 'DELETE', `/reminders/${reminder.id}`, undefined, other.accessToken);
    await call(404, 'GET', `/reminders?taskId=${task.id}`, undefined, other.accessToken);
    const due = await call(201, 'POST', '/reminders', { taskId: closing.id, remindAt: future });
    const changed = new Date(Date.now() + 65_000).toISOString();
    assert.equal((await call(200, 'PATCH', `/reminders/${reminder.id}`, { remindAt: changed })).remindAt, changed);
    const cancelled = await call(201, 'POST', '/reminders', { taskId: task.id, remindAt: future });
    assert.equal((await call(200, 'DELETE', `/reminders/${cancelled.id}`)).status, 'CANCELLED');
    await db.client.$executeRaw`
      INSERT INTO planner_reminders (task_id, remind_at, channel) VALUES (${task.id}::uuid, ${future}::timestamptz, 'EMAIL')
    `;

    // Hold the actual task lock while a worker polls. It must skip the closing task.
    const jobs = databases.map((connection) => new RemindersService(new RemindersRepository(connection)));
    assert.equal((await jobs[0].publishDue(new Date())).length, 0);
    await db.client.$transaction(async (tx) => {
      await tx.$executeRaw`UPDATE planner_tasks SET status = 'DONE', completed_at = now() WHERE id = ${closing.id}::uuid`;
      const during = await jobs[1].publishDue(cutoff);
      assert.ok(during.every(({ id }) => id !== due.id));
    });
    await Promise.all(jobs.map((job) => job.publishDue(cutoff)));
    const inbox = await call(200, 'GET', '/reminders?sentAfter=2000-01-01T00%3A00%3A00Z');
    assert.deepEqual(inbox.items.map(({ id }) => id), [reminder.id]);
    assert.ok(inbox.items[0].sentAt);
    assert.equal((await jobs[1].publishDue(new Date(+cutoff + 60_000))).length, 0);
    const all = (await call(200, 'GET', '/reminders')).items;
    assert.equal(all.find((row) => row.id === due.id).status, 'CANCELLED');
    assert.equal(all.find((row) => row.channel === 'EMAIL').status, 'FAILED');
    assert.equal(all.find((row) => row.channel === 'EMAIL').sentAt, null);
    await call(409, 'PATCH', `/reminders/${reminder.id}`, { remindAt: future });
    const pending = await call(201, 'POST', '/reminders', { taskId: task.id, remindAt: new Date(Date.now() + 180_000).toISOString() });
    await call(200, 'PATCH', `/tasks/${task.id}/status`, { status: 'DONE' });
    assert.equal((await call(200, 'GET', '/reminders')).items.find(({ id }) => id === pending.id).status, 'CANCELLED');
  });

  await t.test('Tiến trình Nest khởi động scheduler, dừng và xử lý backlog khi chạy lại', async () => {
    const today = localDate(new Date(), 'UTC');
    const yesterday = addDays(today, -1);
    const seed = await create('Tái khởi động', addDays(today, -2));
    const rule = await call(201, 'POST', '/recurrences', {
      taskId: seed.id, frequency: 'DAILY', timezone: 'UTC', endDate: yesterday,
    });
    const enqueue = async (offset) => db.client.$executeRaw`
      INSERT INTO planner_reminders (task_id, remind_at)
      VALUES (${seed.id}::uuid, now() - (${offset}::integer * interval '1 minute'))
    `;
    async function bootUntil(expectedSent) {
      const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
      try {
        const previous = process.env.PLANNER_SCHEDULER_ENABLED;
        process.env.PLANNER_SCHEDULER_ENABLED = 'true';
        try {
          await app.init();
        } finally {
          process.env.PLANNER_SCHEDULER_ENABLED = previous;
        }
        for (let i = 0; i < 100; i++) {
          const [{ sent, occurrences }] = await db.client.$queryRaw`
            SELECT (SELECT count(*)::int FROM planner_reminders WHERE task_id = ${seed.id}::uuid AND status = 'SENT') AS sent,
              (SELECT count(*)::int FROM planner_tasks WHERE recurrence_id = ${rule.id}::uuid) AS occurrences
          `;
          if (sent === expectedSent && occurrences === 1) return;
          await new Promise((resolve) => setTimeout(resolve, 25));
        }
        assert.fail('Scheduler chưa xử lý dữ liệu đến hạn sau khi khởi động.');
      } finally {
        await app.close();
      }
    }
    await enqueue(2);
    await bootUntil(1);
    await enqueue(1);
    await bootUntil(2);
  });

  if (process.env.PLANNER_BENCHMARK === 'true') {
    await t.test('Đo thực tế API với 620 công việc trên PostgreSQL local', async (measurement) => {
      await db.client.$executeRaw`
        INSERT INTO planner_tasks (user_id, title, planned_date, status, completed_at)
        SELECT ${owner.user.id}::uuid, 'Đo ' || n, date '2032-03-01' + ((n - 1) % 31),
          CASE WHEN n % 4 = 0 THEN 'DONE' ELSE 'TODO' END,
          CASE WHEN n % 4 = 0 THEN now() END
        FROM generate_series(1, 620) n
      `;
      const plans = await db.client.$queryRaw`
        EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
        SELECT planned_date, status FROM planner_tasks
        WHERE user_id = ${owner.user.id}::uuid AND planned_date BETWEEN '2032-03-01' AND '2032-03-31'
      `;
      const execution = plans[0]['QUERY PLAN'][0];
      measurement.diagnostic(`EXPLAIN monthly range: ${execution.Plan['Node Type']}, ${execution['Execution Time']} ms`);
      for (const path of [
        '/day?date=2032-03-15', '/week?date=2032-03-15', '/month?year=2032&month=3',
        '/statistics?from=2032-03-01&to=2032-03-31',
      ]) {
        for (let i = 0; i < 3; i++) await call(200, 'GET', path);
        const samples = [];
        for (let i = 0; i < 25; i++) {
          const start = performance.now();
          await call(200, 'GET', path);
          samples.push(performance.now() - start);
        }
        samples.sort((a, b) => a - b);
        measurement.diagnostic(`${path} p50=${samples[12].toFixed(2)} ms p95=${samples[23].toFixed(2)} ms (n=25)`);
      }
    });
  }
});
