const assert = require('node:assert/strict');
const { test } = require('node:test');
const { Prisma } = require('../dist/generated/prisma/client.js');
const { isDate, localDate, weekStart, monthEnd, completion } = require('../dist/planner/planner-calendar.js');
const { nextOccurrence } = require('../dist/planner/recurrence-calendar.js');
const { progress, taskCounts } = require('../dist/planner/plans.service.js');
const { PlannerScheduler } = require('../dist/planner/planner.scheduler.js');

test('DATE, múi giờ Việt Nam và tuần giao năm', () => {
  assert.equal(isDate('2028-02-29'), true);
  for (const value of ['2027-02-29', '2028-02-30', '0000-01-01', '2028-2-01', '2028-02-01Z', null]) {
    assert.equal(isDate(value), false);
  }
  assert.equal(localDate(new Date('2026-12-05T16:59:59.999Z')), '2026-12-05');
  assert.equal(localDate(new Date('2026-12-05T17:00:00Z')), '2026-12-06');
  assert.equal(localDate(new Date('2026-12-05T17:00:00Z'), 'UTC'), '2026-12-05');
  assert.equal(weekStart('2027-01-01'), '2026-12-28');
  assert.equal(monthEnd(2028, 2), '2028-02-29');
});

test('Tiến độ loại CANCELLED và tính theo số công việc', () => {
  assert.equal(completion(0, 0), null);
  assert.equal(completion(1, 0), 0);
  assert.equal(completion(1, 1), 100);
  const tasks = [
    { status: 'DONE', overdue: false },
    { status: 'CANCELLED', overdue: false },
    { status: 'TODO', overdue: true },
    { status: 'IN_PROGRESS', overdue: false },
  ];
  assert.deepEqual(progress(taskCounts(tasks)), {
    total: 3, done: 1, incomplete: 2, inProgress: 1, overdue: 1, cancelled: 1, completionRate: 33.33,
  });
});

test('Lịch lặp theo ngày, tuần, tháng, năm và ngày kết thúc', () => {
  const rule = { frequency: 'DAILY', anchorDate: '2026-12-28', repeatInterval: 2, daysOfWeek: null, endDate: null };
  assert.equal(nextOccurrence(rule, rule.anchorDate), '2026-12-30');
  assert.equal(nextOccurrence(rule, '2026-12-31'), '2027-01-01');
  assert.equal(nextOccurrence({ ...rule, endDate: '2026-12-31' }, '2026-12-31'), null);
  const weekly = { ...rule, frequency: 'WEEKLY', anchorDate: '2026-12-30', daysOfWeek: [1, 6] };
  assert.equal(nextOccurrence(weekly, '2026-12-30'), '2027-01-02');
  assert.equal(nextOccurrence(weekly, '2027-01-03'), '2027-01-11');
  assert.equal(nextOccurrence({ ...weekly, daysOfWeek: null }, '2027-01-01'), '2027-01-13');
  const monthly = { ...rule, frequency: 'MONTHLY', anchorDate: '2028-01-31', repeatInterval: 1 };
  assert.equal(nextOccurrence(monthly, '2028-02-01'), '2028-02-29');
  assert.equal(nextOccurrence(monthly, '2028-03-01'), '2028-03-31');
  assert.equal(nextOccurrence(monthly, '2028-04-01'), '2028-04-30');
  const yearly = { ...monthly, frequency: 'YEARLY', anchorDate: '2028-02-29' };
  assert.equal(nextOccurrence(yearly, '2028-03-01'), '2029-02-28');
  assert.equal(nextOccurrence(yearly, '2032-01-01'), '2032-02-29');
  assert.equal(nextOccurrence({ ...rule, anchorDate: '9999-12-31' }, '9999-12-31'), null);
});

test('Scheduler thử lại lỗi tạm thời một lần, rồi tiếp tục các job khác', async (t) => {
  const warning = t.mock.method(console, 'warn', () => {});
  const transient = new Prisma.PrismaClientKnownRequestError('private', {
    code: 'P2010', clientVersion: 'test', meta: { code: '40001' },
  });
  let reminderCalls = 0;
  const generated = [];
  const scheduler = new PlannerScheduler({
    due: async () => [{ userId: 'owner', id: 'bad-rule' }, { userId: 'owner', id: 'next-rule' }],
    generate: async (_owner, id) => {
      generated.push(id);
      if (id === 'bad-rule') throw new Error('private');
    },
  }, {
    publishDue: async () => {
      reminderCalls++;
      throw transient;
    },
  });
  await scheduler.runOnce();
  assert.equal(reminderCalls, 2);
  assert.deepEqual(generated, ['bad-rule', 'next-rule']);
  assert.equal(warning.mock.callCount(), 2);
  assert.ok(warning.mock.calls.every(({ arguments: args }) => !String(args[0]).includes('private')));
  await scheduler.onModuleDestroy();
  await scheduler.runOnce();
  assert.equal(reminderCalls, 2);
});
