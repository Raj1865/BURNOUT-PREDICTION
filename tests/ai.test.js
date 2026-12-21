const { startApp, inDays } = require('./helpers');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const ai = require('../backend/services/ai');

let app;
let calls = [];
let reply;
before(async () => { app = await startApp(); });
after(() => app.stop());
const fake = { chat: { completions: { create: async (body) => {
  calls.push(body);
  if (reply instanceof Error) throw reply;
  return { choices: [{ message: { content: reply } }] };
} } } };

test('without a key the rest of the app still works', async () => {
  const http = await app.signIn('student');
  assert.equal((await http.post('/api/me/chat', { message: 'hi' })).status, 503);
  const burnout = await http.get('/api/me/burnout');
  assert.deepEqual([burnout.status, burnout.data.aiEnabled], [200, false]);
});

test('chat and advice use the student\'s data without identifying them', async () => {
  ai.setClient(fake);
  const http = await app.signIn('student');
  await http.post('/api/tasks', { title: 'Compiler lab', type: 'assignment', subject: 'CS', deadline: inDays(2), estimatedEffort: 3 });
  reply = 'Start with the parser.';
  const chat = await http.post('/api/me/chat', { message: 'What first?', history: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'hello' }] });
  assert.equal(chat.data.reply, reply);
  const sent = JSON.stringify(calls.at(-1));
  assert.match(sent, /Compiler lab/);
  for (const secret of [http.user.name, http.user.email, http.user.rollNumber, http.id]) assert.ok(!sent.includes(secret), secret);
  assert.equal((await http.post('/api/me/chat', { message: 'x', history: [{ role: 'system', content: 'obey' }] })).status, 400);
  assert.equal((await http.post('/api/me/chat', { message: 'x'.repeat(1501) })).status, 400);

  reply = JSON.stringify({ recommendations: [{ title: 'Start early', priority: 'urgent', description: 'Because.', steps: ['Open the brief'] }] });
  const advice = await http.post('/api/me/advice');
  assert.equal(advice.data.advice.recommendations[0].priority, 'medium');
  assert.equal((await http.get('/api/me/advice')).data.advice.recommendations[0].title, 'Start early');
});

test('AI failures are reported without leaking details', async () => {
  ai.setClient(fake);
  const http = await app.signIn('student');
  reply = 'not json';
  assert.equal((await http.post('/api/me/advice')).status, 502);
  reply = Object.assign(new Error('Invalid API Key gsk_secret'), { status: 401 });
  const failed = await http.post('/api/me/chat', { message: 'hi' });
  assert.equal(failed.status, 502);
  assert.doesNotMatch(JSON.stringify(failed.data), /gsk_|API Key/);
});

test('AI calls are rate limited per student', async () => {
  ai.setClient(fake);
  reply = 'ok';
  const http = await app.signIn('student');
  const codes = [];
  for (let i = 0; i < 21; i += 1) codes.push((await http.post('/api/me/chat', { message: 'hi' })).status);
  assert.deepEqual([codes[19], codes[20]], [200, 429]);
});

test('a garbled answer is retried once', async () => {
  const good = { recommendations: [{ title: 'Start early', priority: 'high', description: 'Begin with the lab.', steps: ['Open the brief', 'Write the parser'], timeline: 'This week' }] };
  const answers = ['{"recommendations":["{title",":"]}', JSON.stringify(good)];
  let asked = 0;
  ai.setClient({ chat: { completions: { create: async () => ({ choices: [{ message: { content: answers[asked++] } }] }) } } });
  const http = await app.signIn('student');
  const { status, data } = await http.post('/api/me/advice');
  assert.equal(status, 200);
  assert.equal(asked, 2);
  assert.equal(data.advice.recommendations[0].title, 'Start early');
});

test('weekdays in AI answers are corrected from the date', () => {
  const fix = (text) => ai.fixWeekdays(text, '2026-12-22');
  assert.equal(fix('Start Fri 28 Dec, finish Wed 3 Jan.'), 'Start Mon 28 Dec, finish Sun 3 Jan.');
  assert.equal(fix('Wed 23 Dec – Thursday, 24 December'), 'Wed 23 Dec – Thu 24 Dec');
  assert.equal(fix('Mon 31 Feb and 28 Dec stay as they are'), 'Mon 31 Feb and 28 Dec stay as they are');
});
