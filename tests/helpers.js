process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-1234';
process.env.INVITE_CODE = 'test-invite-code';
process.env.GROQ_API_KEY = '';
process.env.APP_TIMEZONE = 'Asia/Kolkata';

const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const PASSWORD = 'Testing-pass-1';
const HOUR = 3600000;

async function startApp() {
  const mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const { createApp } = require('../backend/app');
  const User = require('../backend/models/User');
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  const server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  // A small client that remembers its session cookie, like a browser.
  function client() {
    let cookie = '';
    const call = async (method, path, body, options = {}) => {
      const form = body instanceof FormData;
      const response = await fetch(base + path, {
        method, redirect: 'manual',
        headers: {
          ...(cookie && { cookie }), ...(!options.noHeader && { 'X-Requested-With': 'BondBeyond' }),
          ...(body !== undefined && !form && { 'Content-Type': 'application/json' }), ...options.headers
        },
        body: body === undefined ? undefined : form || typeof body === 'string' ? body : JSON.stringify(body)
      });
      const set = response.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const text = await response.text();
      let data = text;
      try { data = JSON.parse(text); } catch { /* not JSON */ }
      return { status: response.status, data, headers: response.headers, setCookie: set };
    };
    return {
      get: (p, o) => call('GET', p, undefined, o), post: (p, b = {}, o) => call('POST', p, b, o),
      put: (p, b = {}, o) => call('PUT', p, b, o), delete: (p, b, o) => call('DELETE', p, b, o),
      get cookie() { return cookie; }, set cookie(v) { cookie = v; }
    };
  }

  let n = 0;
  async function signIn(role, extra = {}) {
    n += 1;
    const user = await User.create({
      name: `${role} ${n}`, email: `${role}${n}@example.test`, password: PASSWORD, role, department: 'CSE',
      ...(role === 'student' && { semester: 5, batch: '2024', rollNumber: `24BCE${1000 + n}` }),
      ...(role === 'proctor' && { proctorId: `PROC${n}` }), ...(role === 'admin' && { adminLevel: 'super' }), ...extra
    });
    const http = client();
    const { status } = await http.post('/api/auth/login', { email: user.email, password: PASSWORD });
    if (status !== 200) throw new Error(`login failed: ${status}`);
    return Object.assign(http, { user, id: String(user._id) });
  }

  return {
    base, client, signIn, PASSWORD,
    stop: async () => { server.closeAllConnections(); server.close(); await mongoose.disconnect(); await mongo.stop(); }
  };
}

const inDays = (n) => new Date(Date.now() + n * 24 * HOUR).toISOString();

module.exports = { startApp, inDays, PASSWORD };
