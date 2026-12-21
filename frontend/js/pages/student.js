import { h, get, post, put, icon, shell, pageHead, panel, empty, notice, failed, field, form, dialog, toast, attempt, typeChip, NAMES, riskChip,
  fmt, relativeDay, daysUntil, asDate, plural, segments } from '../core.js';
import { riskPanel, factorList } from '../risk.js';
import { workloadChart, scoreChart } from '../charts.js';
import { taskDialog } from '../taskDialog.js';
import { assistant } from '../assistant.js';

const { user, main } = await shell(['student']);
let range = 30;

const greeting = () => { const n = new Date().getHours(); return n < 12 ? 'Good morning' : n < 17 ? 'Good afternoon' : 'Good evening'; };
const steps = (items, sub) => h('ol', { class: 'steps' }, items.map((a) => h('li', null,
  h('div', { class: 'row between', style: { flexWrap: 'nowrap', alignItems: 'flex-start' } }, h('h3', null, a.title), sub(a)),
  h('p', { class: 'muted' }, a.description), h('ul', null, a.steps.map((step) => h('li', null, step))))));
const priority = (a) => riskChip(a.priority, a.timeline || { high: 'Do first', medium: 'This week', low: 'Keep going' }[a.priority]);

function messagesPanel(items) {
  const pending = items.filter((i) => i.status === 'pending');
  if (!pending.length) return null;
  return panel('Messages from your proctor', null, null, h('ul', { class: 'steps' }, pending.map((m) => h('li', null,
    h('div', { class: 'row' }, h('h3', null, m.proctorId?.name || 'Your proctor'), typeChip(m.type), h('span', { class: 'small muted' }, relativeDay(m.createdAt))),
    h('p', { style: { margin: '6px 0 12px', whiteSpace: 'pre-line' } }, m.message),
    h('button', { class: 'btn sm', type: 'button', onclick: () => dialog('Acknowledge message', (close) => form({
      submit: 'Acknowledge', cancel: close, onsubmit: async (v) => { await put(`/me/interventions/${m._id}`, v); close(); toast('Your proctor has been told'); load(); }
    }, field('Reply (optional)', 'response', { type: 'textarea', required: false, maxLength: 500 }))) }, 'Acknowledge and reply')))));
}

function agenda(tasks, events) {
  const items = [
    ...tasks.filter((t) => !t.completed && daysUntil(t.deadline) <= 7).map((t) => ({ date: t.deadline, title: t.title, note: `${NAMES[t.type]}, ${t.subject}, ${t.estimatedEffort}h`, late: new Date(t.deadline) < new Date() })),
    ...events.filter((e) => daysUntil(e.endDate) >= 0).map((e) => ({ date: daysUntil(e.startDate) < 0 ? new Date() : e.startDate, title: e.title, note: [NAMES[e.type], e.venue].filter(Boolean).join(', ') }))
  ].sort((a, b) => asDate(a.date) - asDate(b.date)).slice(0, 8);
  return panel('Next seven days', null, h('a', { class: 'btn quiet sm', href: '/calendar' }, 'Open calendar'), items.length
    ? h('ul', { class: 'list' }, items.map((i) => h('li', null, h('div', { class: 'date-tile' }, fmt(i.date, { weekday: 'short' }), h('b', null, new Date(i.date).getDate())),
      h('div', { class: 'grow' }, h('div', { class: 'clip', style: { fontWeight: 600 } }, i.title), h('div', { class: 'small muted' }, i.note)),
      i.late ? riskChip('high', 'Overdue') : h('span', { class: 'small muted' }, relativeDay(i.date)))))
    : empty('Nothing due', 'Your next seven days are clear.'));
}

function advicePanel(enabled, advice) {
  const body = h('div');
  const button = h('button', { class: 'btn sm', type: 'button', onclick: attempt(async () => {
    button.disabled = true;
    button.textContent = 'Writing advice…';
    try { draw((await post('/me/advice')).advice); } finally { button.disabled = false; button.textContent = 'Get new advice'; }
  }) }, advice ? 'Get new advice' : 'Get advice');
  function draw(data) {
    body.replaceChildren(data ? steps(data.recommendations, priority)
      : empty('No advice yet today', enabled ? 'Get suggestions written for your own tasks, dates and marks.' : 'The AI service is not set up on this server.'));
  }
  draw(advice);
  return panel('Personal advice', 'Written by AI from your schedule and marks. Your name and email are never sent.', enabled && button, body);
}

function workloadPanel(data) {
  const { stats } = data;
  const body = h('div');
  const draw = (d) => body.replaceChildren(workloadChart(d.days, d.highLoad));
  draw(data);
  return h('section', { class: 'panel' }, h('header', null, h('div', null, h('h2', null, 'Workload'), h('p', null, 'Hours weighted by type, counted on the day work is due')),
    segments('Period', [[14, '14 days'], [30, '30 days'], [90, '90 days']], range, attempt(async (n) => { range = n; draw(await get(`/me/workload?days=${n}`)); }))),
  body, h('dl', { class: 'stats', style: { marginTop: '18px' } }, [
    ['Last 7 days', stats.thisWeek], ['Your typical week', stats.typicalWeek], ['Heavy days', stats.heavyDays], ['Busiest day', stats.peak.total, stats.peak.total ? fmt(stats.peak.date, { day: 'numeric', month: 'short' }) : '']
  ].map(([label, value, extra]) => h('div', null, h('dt', null, label), h('dd', null, value, extra && h('small', null, ` ${extra}`))))));
}

async function load() {
  try {
    // The first request stores today's score; the others then read a settled state.
    const burnout = await get('/me/burnout');
    const week = new Date(Date.now() + 7 * 86400000).toISOString();
    const [workload, history, tasks, events, messages, advice] = await Promise.all([
      get(`/me/workload?days=${range}`), get('/me/burnout/history?days=30'), get('/tasks'), get(`/calendar?from=${new Date().toISOString()}&to=${week}`), get('/me/interventions'), get('/me/advice')
    ]);
    const main1 = burnout.factors.filter((f) => f.points > 0).sort((a, b) => b.points - a.points)[0];
    const isNew = !tasks.length && burnout.factors.at(-1).detail.startsWith('No grades');
    main.replaceChildren(pageHead(`${greeting()}, ${user.name.split(' ')[0]}`, fmt(new Date(), { weekday: 'long', day: 'numeric', month: 'long' }),
      h('button', { class: 'btn primary', type: 'button', onclick: () => taskDialog(null, load) }, icon('plus', 18), 'Add task')),
    h('div', { class: 'stack' },
      isNew && notice('info', h('strong', null, 'Your score is only as good as what you add. '), 'Start with your upcoming deadlines, then add recent marks on the Grades page.'),
      burnout.limits && notice(burnout.risk, burnout.limits),
      riskPanel(burnout, main1 ? `Mostly from: ${main1.label.toLowerCase()}. ${main1.detail}.` : 'Nothing in your schedule is raising your score.'),
      messagesPanel(messages),
      h('div', { class: 'duo' }, panel('What to do next', null, null, steps(burnout.actions, priority)),
        h('div', { class: 'stack' }, agenda(tasks, events), panel('What makes up your score', null, null, factorList(burnout.factors)))),
      workloadPanel(workload),
      h('div', { class: 'duo' }, advicePanel(advice.enabled, advice.advice),
        panel('Score history', history.length > 1 ? `Last ${plural(history.length, 'day')} with a recorded score` : 'One point is recorded each day', null, scoreChart(history)))));
  } catch (error) { main.replaceChildren(failed(error, load)); }
}

main.replaceChildren(h('div', { class: 'stack' }, h('div', { class: 'skeleton' }), h('div', { class: 'skeleton' })));
await load();
assistant();
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (Date.now() - hiddenAt > 300000 && !document.querySelector('dialog[open]')) load();
});
