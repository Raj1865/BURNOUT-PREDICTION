const { startApp, inDays, PASSWORD } = require('./helpers');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

let app;
before(async () => { app = await startApp(); });
after(() => app.stop());

test('proctors reach only their own students, and messages go both ways', async () => {
  const [mine, other] = [await app.signIn('proctor'), await app.signIn('proctor')];
  const student = await app.signIn('student', { assignedProctor: mine.id });
  assert.deepEqual((await mine.get('/api/proctor/students')).data.map((s) => s.id), [student.id]);
  assert.deepEqual((await other.get('/api/proctor/students')).data, []);
  assert.equal((await other.get(`/api/proctor/students/${student.id}`)).status, 404);
  const message = { studentId: student.id, type: 'suggestion', message: 'Let us meet on Friday' };
  assert.equal((await other.post('/api/proctor/interventions', message)).status, 404);
  assert.equal((await mine.get(`/api/proctor/students/${student.id}`)).data.factors.length, 5);

  const sent = await mine.post('/api/proctor/interventions', message);
  assert.equal(sent.status, 201);
  const inbox = (await student.get('/api/me/interventions')).data;
  assert.equal(inbox[0].message, message.message);
  assert.equal((await student.get('/api/notifications')).data.unread, 1);
  assert.equal((await student.put(`/api/me/interventions/${inbox[0]._id}`, { response: 'Thank you' })).data.status, 'acknowledged');
  assert.equal((await student.put(`/api/me/interventions/${inbox[0]._id}`, {})).status, 409);
  assert.match((await mine.get('/api/notifications')).data.items[0].title, /acknowledged/);
  assert.equal((await other.put(`/api/proctor/interventions/${inbox[0]._id}`, { status: 'resolved' })).status, 404);
  assert.equal((await mine.put(`/api/proctor/interventions/${inbox[0]._id}`, { status: 'resolved' })).data.status, 'resolved');
});

test('admin manages users without being able to lock themselves out', async () => {
  const admin = await app.signIn('admin');
  const proctor = (await admin.post('/api/admin/users', { role: 'proctor', name: 'Prof Rao', email: 'rao@example.test', password: PASSWORD, department: 'CSE', proctorId: 'RAO01' })).data.user;
  const body = { role: 'student', name: 'Asha K', email: 'asha@example.test', password: PASSWORD, department: 'CSE', semester: 4, batch: '2025', rollNumber: '25BCE1111', assignedProctor: proctor.id };
  const student = (await admin.post('/api/admin/users', body)).data.user;
  assert.equal(student.assignedProctor, proctor.id);
  const edited = await admin.put(`/api/admin/users/${student.id}`, { ...body, semester: 5, role: 'admin', adminLevel: 'super' });
  assert.deepEqual([edited.data.user.semester, edited.data.user.role], [5, 'student']);
  assert.equal((await admin.put(`/api/admin/users/${admin.id}/status`, { isActive: false })).status, 400);
  assert.equal((await admin.delete(`/api/admin/users/${admin.id}`)).status, 400);
  assert.equal((await admin.get('/api/admin/users?search=asha')).data.length, 1);
  assert.equal((await admin.get('/api/admin/users?search=.*')).data.length, 0);
  assert.equal((await admin.get('/api/admin/users?role[$ne]=x')).status, 200);
  assert.equal((await admin.delete(`/api/admin/users/${proctor.id}`)).status, 200);
  assert.equal((await admin.get('/api/admin/users?search=asha')).data[0].assignedProctor, null);
});

test('admin levels are enforced', async () => {
  const limited = await app.signIn('admin', { adminLevel: 'limited' });
  const dept = await app.signIn('admin', { adminLevel: 'department', department: 'ECE' });
  const [superAdmin, cse, ece] = [await app.signIn('admin'), await app.signIn('student'), await app.signIn('student', { department: 'ECE' })];
  assert.equal((await limited.get('/api/admin/users')).status, 403);
  assert.equal((await limited.get('/api/admin/export/students')).status, 403);
  assert.equal((await limited.get('/api/admin/overview')).status, 200);
  assert.equal((await dept.put(`/api/admin/users/${ece.id}/status`, { isActive: true })).status, 200);
  assert.equal((await dept.put(`/api/admin/users/${cse.id}/status`, { isActive: false })).status, 404);
  assert.ok((await dept.get('/api/admin/users')).data.every((u) => u.department === 'ECE'));
  const newAdmin = { role: 'admin', name: 'Sneaky', email: 'sneaky@example.test', password: PASSWORD, adminLevel: 'super', department: 'ECE' };
  assert.equal((await dept.post('/api/admin/users', newAdmin)).status, 403);
  assert.equal((await superAdmin.post('/api/admin/users', newAdmin)).status, 201);
  assert.equal((await cse.post('/api/admin/users', newAdmin)).status, 403);
});

test('overview reports real risk, and exports are safe to open', async () => {
  const admin = await app.signIn('admin', { department: 'CIVIL' });
  const student = await app.signIn('student', { name: '=HYPERLINK("http://x")', department: 'MECH' });
  for (const n of [1, 2, 3]) await student.post('/api/tasks', { title: 'Exam', type: 'exam', subject: 'X', deadline: inDays(n), estimatedEffort: 5 });
  const { data } = await admin.get('/api/admin/overview');
  assert.deepEqual(data.departments.find((d) => d.department === 'MECH'), { department: 'MECH', total: 1, high: 0, medium: 1, low: 0 });
  assert.equal(data.risk.total, data.students);
  assert.equal((await admin.get('/api/admin/trends')).data.length, 1);
  const csv = await admin.get('/api/admin/export/students');
  assert.match(csv.headers.get('content-type'), /text\/csv/);
  assert.match(csv.data, /"'=HYPERLINK\(""http/);
});

test('institutional calendar: create, edit, bulk, clear', async () => {
  const [admin, student] = [await app.signIn('admin'), await app.signIn('student')];
  await student.post('/api/calendar/personal', { title: 'Mine', startDate: '2026-12-29' });
  const { event } = (await admin.post('/api/admin/calendar', { title: 'CAT 1', type: 'exam', startDate: '2026-12-28', endDate: '2026-12-30' })).data;
  assert.equal(event.startDate, '2026-12-27T18:30:00.000Z');
  assert.equal((await student.delete(`/api/calendar/personal/${event._id}`)).status, 404);
  assert.equal((await admin.put(`/api/admin/calendar/${event._id}`, { title: 'CAT 1 (moved)', type: 'exam', startDate: '2026-12-29' })).data.event.title, 'CAT 1 (moved)');
  assert.equal((await admin.post('/api/admin/calendar', { title: 'Bad', startDate: '2026-12-28', endDate: '2026-12-01' })).status, 400);
  const bulk = await admin.post('/api/admin/calendar/bulk', { events: [{ title: 'Term starts', type: 'academic', startDate: '2027-01-04' }, { title: 'Pongal', type: 'holiday', startDate: '2027-01-14' }] });
  assert.equal(bulk.data.count, 2);
  assert.match((await admin.post('/api/admin/calendar/bulk', { events: [{ title: 'Ok', startDate: '2027-01-04' }, { title: '', startDate: '2027-01-04' }] })).data.error, /^Item 2/);
  assert.equal((await student.get('/api/calendar')).data.length, 4);
  assert.equal((await admin.delete('/api/admin/calendar', {})).status, 400);
  assert.equal((await admin.delete('/api/admin/calendar', { confirm: 'DELETE ALL' })).data.count, 3);
  assert.deepEqual((await student.get('/api/calendar')).data.map((e) => e.title), ['Mine']);
});
