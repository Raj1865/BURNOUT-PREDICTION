const { startApp, PASSWORD } = require('./helpers');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

let app;
before(async () => { app = await startApp(); });
after(() => app.stop());

const student = (n, extra) => ({
  inviteCode: 'test-invite-code', name: 'New Student', email: `new${n}@example.test`, password: PASSWORD,
  rollNumber: `24BCE20${n}`, department: 'CSE', semester: 3, batch: '2025', ...extra
});

test('sign-up: invite code, first account is owner, later accounts are only ever students', async () => {
  const http = app.client();
  assert.deepEqual((await http.get('/api/auth/setup')).data, { needsOwner: true, registrationOpen: true });
  for (const inviteCode of [undefined, '', 'wrong', { $ne: null }]) {
    assert.equal((await http.post('/api/auth/register', student(10, { inviteCode }))).status, 403);
  }
  const owner = await http.post('/api/auth/register', student(11));
  assert.deepEqual([owner.status, owner.data.user.role, owner.data.user.adminLevel], [201, 'admin', 'super']);
  const sneaky = await app.client().post('/api/auth/register', student(12, { role: 'admin', adminLevel: 'super', isActive: true, tokenVersion: 9 }));
  assert.deepEqual([sneaky.status, sneaky.data.user.role, sneaky.data.user.adminLevel], [201, 'student', undefined]);
  assert.equal((await app.client().post('/api/auth/register', student(12))).status, 409);
  assert.equal((await app.client().post('/api/auth/register', student(13, { password: 'short' }))).status, 400);
});

test('session cookie is not readable by scripts and responses never contain the password', async () => {
  const http = await app.signIn('student');
  const login = await http.post('/api/auth/login', { email: http.user.email, password: PASSWORD });
  assert.match(login.setCookie, /HttpOnly/);
  assert.match(login.setCookie, /SameSite=Strict/);
  const me = await http.get('/api/auth/me');
  assert.equal(me.status, 200);
  assert.doesNotMatch(JSON.stringify([login.data, me.data]), /password|\$2[aby]\$|token/i);
});

test('bad credentials, injection and forged tokens are refused', async () => {
  const http = await app.signIn('student');
  const wrong = await app.client().post('/api/auth/login', { email: http.user.email, password: 'nope-nope-nope' });
  const unknown = await app.client().post('/api/auth/login', { email: 'nobody@example.test', password: 'nope-nope-nope' });
  assert.deepEqual([wrong.status, wrong.data], [unknown.status, unknown.data]);
  assert.equal((await app.client().post('/api/auth/login', { email: { $gt: '' }, password: { $gt: '' } })).status, 400);
  const forge = app.client();
  for (const token of ['junk', jwt.sign({ sub: http.id, v: 0 }, 'other-secret'), jwt.sign({ sub: http.id, v: 0 }, '', { algorithm: 'none' })]) {
    forge.cookie = `bb_session=${token}`;
    assert.equal((await forge.get('/api/auth/me')).status, 401);
  }
});

test('changing a password signs out other devices; deactivation is immediate', async () => {
  const phone = await app.signIn('student');
  const laptop = app.client();
  await laptop.post('/api/auth/login', { email: phone.user.email, password: PASSWORD });
  assert.equal((await laptop.put('/api/auth/password', { currentPassword: 'wrong-wrong', newPassword: 'Another-pass-2' })).status, 400);
  assert.equal((await laptop.put('/api/auth/password', { currentPassword: PASSWORD, newPassword: 'Another-pass-2' })).status, 200);
  assert.equal((await laptop.get('/api/auth/me')).status, 200);
  assert.equal((await phone.get('/api/auth/me')).status, 401);

  const admin = await app.signIn('admin');
  assert.equal((await admin.put(`/api/admin/users/${phone.id}/status`, { isActive: false })).status, 200);
  assert.equal((await laptop.get('/api/auth/me')).status, 401);
});

test('repeated failed logins are locked out', async () => {
  const http = await app.signIn('student');
  const attacker = app.client();
  const codes = [];
  for (let i = 0; i < 9; i += 1) codes.push((await attacker.post('/api/auth/login', { email: http.user.email, password: `guess-${i}-guess` })).status);
  assert.deepEqual([codes[7], codes[8]], [401, 429]);
});

test('cross-site style requests are blocked, and logout works', async () => {
  const http = await app.signIn('student');
  assert.equal((await http.post('/api/tasks', {}, { noHeader: true })).status, 403);
  await http.post('/api/auth/logout');
  assert.equal((await http.get('/api/auth/me')).status, 401);
});

test('security headers, private files and error handling', async () => {
  const http = app.client();
  const page = await http.get('/login');
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-security-policy'), /script-src 'self'(;|$)/);
  assert.match(page.headers.get('x-robots-tag'), /noindex/);
  assert.equal(page.headers.get('x-powered-by'), null);
  assert.equal(page.headers.get('access-control-allow-origin'), null);
  for (const path of ['/.env', '/package.json', '/backend/server.js', '/..%2f.env', '/../.env', '/%2e%2e/.env']) {
    assert.equal((await http.get(path)).status >= 400, true, path);
  }
  assert.equal((await http.get('/pages/student.html')).headers.get('location'), '/student');
  assert.equal((await http.post('/api/auth/login', '{bad', { headers: { 'Content-Type': 'application/json' } })).status, 400);
  assert.equal((await http.get('/health')).data.status, 'ok');
});

test('every private route needs a session', async () => {
  const http = app.client();
  for (const path of ['auth/me', 'notifications', 'calendar', 'tasks', 'grades', 'me/burnout', 'me/workload', 'proctor/students', 'admin/users', 'admin/overview', 'admin/export/students']) {
    assert.equal((await http.get(`/api/${path}`)).status, 401, path);
  }
});
