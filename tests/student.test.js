const { startApp, inDays } = require('./helpers');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

let app;
before(async () => { app = await startApp(); });
after(() => app.stop());

const task = (n, extra = {}) => ({ title: `Task ${n}`, type: 'assignment', subject: 'Maths', deadline: inDays(n), estimatedEffort: 3, ...extra });

test('task lifecycle and validation', async () => {
  const http = await app.signIn('student');
  const { status, data } = await http.post('/api/tasks', task(3, { studentId: '0'.repeat(24), completed: true }));
  assert.equal(status, 201);
  assert.equal(data.task.studentId, http.id);
  assert.equal(data.task.completed, false);
  for (const bad of [{ title: '' }, { type: 'party' }, { deadline: 'soon' }, { estimatedEffort: -1 }, { estimatedEffort: 5000 }, { title: { $gt: '' } }]) {
    const response = await http.post('/api/tasks', task(3, bad));
    assert.equal(response.status, 400, JSON.stringify(bad));
    assert.ok(response.data.error.length < 100);
  }
  const done = await http.put(`/api/tasks/${data.task._id}`, { completed: true });
  assert.ok(done.data.task.completed && done.data.task.completedAt);
  assert.equal((await http.delete(`/api/tasks/${data.task._id}`)).status, 200);
  assert.equal((await http.put('/api/tasks/not-an-id', {})).status, 404);
});

test('students cannot touch each other\'s data', async () => {
  const [a, b] = [await app.signIn('student'), await app.signIn('student')];
  const { data } = await a.post('/api/tasks', task(3));
  const event = await a.post('/api/calendar/personal', { title: 'Private', startDate: '2026-12-30' });
  const grade = await a.post('/api/grades', { subject: 'Maths', examType: 'quiz', marks: 5, maxMarks: 10, date: '2026-01-10' });
  assert.equal((await b.put(`/api/tasks/${data.task._id}`, { completed: true })).status, 404);
  assert.equal((await b.delete(`/api/tasks/${data.task._id}`)).status, 404);
  assert.equal((await b.delete(`/api/grades/${grade.data.grade._id}`)).status, 404);
  assert.equal((await b.put(`/api/calendar/personal/${event.data.event._id}`, { title: 'Mine', startDate: '2026-12-30' })).status, 404);
  assert.deepEqual((await b.get('/api/calendar')).data, []);
  for (const path of ['admin/users', 'admin/overview', 'proctor/students', `proctor/students/${a.id}`]) {
    assert.equal((await b.get(`/api/${path}`)).status, 403, path);
  }
});

test('risk rises with deadlines, blocks overload, alerts once and falls when work is done', async () => {
  const proctor = await app.signIn('proctor');
  const http = await app.signIn('student', { assignedProctor: proctor.id });
  for (const n of [1, 2, 3]) assert.equal((await http.post('/api/tasks', task(n, { type: 'exam', estimatedEffort: 6 }))).status, 201);
  let burnout = (await http.get('/api/me/burnout')).data;
  assert.deepEqual([burnout.score, burnout.risk], [30, 'medium']);
  assert.match((await http.post('/api/tasks', task(9, { type: 'exam' }))).data.warning, /30\/100/);

  const rows = ['Maths', 'Physics', 'Maths', 'Physics'].map((subject, i) => ({ subject, examType: 'quiz', marks: 4, maxMarks: 10, date: `2026-0${i + 1}-10` }));
  assert.equal((await http.post('/api/grades/bulk', { grades: rows })).data.count, 4);
  burnout = (await http.get('/api/me/burnout')).data;
  assert.deepEqual([burnout.score, burnout.risk], [60, 'high']);
  assert.ok(burnout.limits && burnout.actions.some((a) => a.priority === 'high'));

  const blocked = await http.post('/api/tasks', task(5, { type: 'project' }));
  assert.deepEqual([blocked.status, blocked.data.blocked, blocked.data.score], [403, true, 60]);
  assert.equal((await http.post('/api/tasks', task(20, { estimatedEffort: 2 }))).status, 201);

  await http.get('/api/me/burnout');
  for (const [person, title] of [[http, /Your burnout risk is high/], [proctor, /is at high risk/]]) {
    const { items, unread } = (await person.get('/api/notifications')).data;
    assert.equal(unread, 1);
    assert.match(items[0].title, title);
  }

  // A small task cannot be edited into a blocked one.
  const tasks = (await http.get('/api/tasks')).data;
  assert.equal((await http.put(`/api/tasks/${tasks.at(-1)._id}`, { type: 'exam' })).status, 403);
  for (const t of tasks) await http.put(`/api/tasks/${t._id}`, { completed: true });
  burnout = (await http.get('/api/me/burnout')).data;
  assert.equal(burnout.risk, 'medium');
  assert.equal((await http.get('/api/me/burnout/history')).data.length, 1);
});

test('simultaneous dashboard requests store one analysis per day', async () => {
  const http = await app.signIn('student');
  const results = await Promise.all(Array.from({ length: 8 }, () => http.get('/api/me/burnout')));
  assert.ok(results.every((r) => r.status === 200));
  assert.equal((await http.get('/api/me/burnout/history')).data.length, 1);
});

test('workload covers every day and ignores holidays', async () => {
  const http = await app.signIn('student');
  await http.post('/api/tasks', task(0, { estimatedEffort: 4 }));
  await http.post('/api/calendar/personal', { title: 'Rest', type: 'holiday', startDate: inDays(0) });
  const { days, stats } = (await http.get('/api/me/workload?days=30')).data;
  assert.equal(days.length, 30);
  assert.equal(days.at(-1).total, 6);
  assert.equal(stats.thisWeek, 6);
  assert.equal((await http.get('/api/me/workload?days=99999')).status, 400);
});

test('grades reject impossible marks', async () => {
  const http = await app.signIn('student');
  const base = { subject: 'Maths', examType: 'quiz', marks: 8, maxMarks: 10, date: '2026-01-10' };
  assert.equal((await http.post('/api/grades', base)).data.grade.percentage, 80);
  for (const bad of [{ marks: 11 }, { maxMarks: 0 }, { marks: 'x' }, { date: '2026-13-40' }]) {
    assert.equal((await http.post('/api/grades', { ...base, ...bad })).status, 400, JSON.stringify(bad));
  }
});
