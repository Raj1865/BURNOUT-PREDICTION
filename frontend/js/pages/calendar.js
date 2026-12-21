import { h, get, del, icon, iconButton, shell, pageHead, segments, dialog, empty, failed, toast, attempt, confirmDialog, typeChip, fmt, dayOf, asDate, dateRange } from '../core.js';
import { eventDialog } from '../eventDialog.js';
import { assistant } from '../assistant.js';

const { user, main } = await shell(['student', 'proctor']);
const isStudent = user.role === 'student';
let month = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let view = 'month';
let items = [];
const title = h('h2', { style: { minWidth: '150px', textAlign: 'center' }, 'aria-live': 'polite' });
const body = h('section', { class: 'panel flush' });
const BASE = '/calendar/personal';
const on = (day) => items.filter((i) => i.from <= day && i.to >= day);

const line = (i, close) => h('li', null, h('div', { class: 'grow' }, h('div', { class: 'row' }, h('strong', null, i.title), typeChip(i.kind === 'task' ? 'deadline' : i.type)),
  h('div', { class: 'small muted' }, [i.kind === 'task' ? `Task, ${i.subject}` : dateRange(i.startDate, i.endDate), i.venue, i.kind === 'event' && !i.isPersonal && 'Shared with everyone'].filter(Boolean).join(' · ')),
  i.description && h('p', { class: 'small' }, i.description)),
i.isPersonal && h('div', { class: 'actions' }, iconButton('edit', `Edit ${i.title}`, () => { close?.(); eventDialog(BASE, i, load); }), iconButton('trash', `Delete ${i.title}`, attempt(async () => {
  close?.();
  if (!(await confirmDialog('Delete this event?', `"${i.title}" will be removed for good.`, 'Delete event'))) return;
  await del(`${BASE}/${i._id}`);
  toast('Event deleted');
  await load();
}))));

function openDay(day) {
  dialog(fmt(day, { weekday: 'long', day: 'numeric', month: 'long' }), (close) => h('div', null,
    on(day).length ? h('ul', { class: 'list' }, on(day).map((i) => line(i, close))) : empty('Nothing on this day', 'You can add a personal event.'),
    h('div', { class: 'dialog-foot' }, h('button', { class: 'btn primary', type: 'button', onclick: () => { close(); eventDialog(BASE, null, load, day); } }, icon('plus', 18), 'Add event'))));
}

function draw() {
  title.textContent = fmt(month, { month: 'long', year: 'numeric' });
  if (view === 'list') {
    const first = dayOf(month);
    const last = dayOf(new Date(month.getFullYear(), month.getMonth() + 1, 0));
    const list = items.filter((i) => i.to >= first && i.from <= last);
    body.replaceChildren(h('div', { style: { padding: '20px' } }, list.length ? h('ul', { class: 'list' }, list.map((i) => {
      const li = line(i);
      li.prepend(h('div', { class: 'date-tile' }, fmt(i.from, { weekday: 'short' }), h('b', null, asDate(i.from).getDate())));
      return li;
    })) : empty('Nothing this month', 'Events and task deadlines appear here.')));
    return;
  }
  const start = new Date(month);
  start.setDate(1 - ((month.getDay() + 6) % 7)); // weeks start on Monday
  const weeks = Math.ceil((((month.getDay() + 6) % 7) + new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()) / 7);
  const today = dayOf(new Date());
  body.replaceChildren(h('div', { class: 'cal' }, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => h('div', null, d)),
    Array.from({ length: weeks * 7 }, (_, i) => {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const day = dayOf(date);
      const list = on(day);
      return h('button', { type: 'button', class: `${date.getMonth() === month.getMonth() ? '' : 'out'} ${day === today ? 'today' : ''}`, onclick: () => openDay(day),
        'aria-label': `${fmt(day, { weekday: 'long', day: 'numeric', month: 'long' })}, ${list.length ? list.map((x) => x.title).join(', ') : 'nothing scheduled'}` },
      h('span', { class: 'day' }, date.getDate()), list.slice(0, list.length > 3 ? 2 : 3).map((x) => h('span', { class: `ev ${x.kind === 'task' ? 'task' : x.type}`, title: x.title }, x.title)),
      list.length > 3 && h('span', { class: 'more' }, `+${list.length - 2}`));
    })));
}

async function load() {
  const from = new Date(month.getFullYear(), month.getMonth(), -6).toISOString();
  const to = new Date(month.getFullYear(), month.getMonth() + 1, 7).toISOString();
  try {
    const [events, tasks] = await Promise.all([get(`/calendar?from=${from}&to=${to}`), isStudent ? get('/tasks') : []]);
    items = [
      ...events.map((e) => ({ ...e, kind: 'event', from: dayOf(e.startDate), to: dayOf(e.endDate) })),
      ...tasks.filter((t) => !t.completed).map((t) => ({ ...t, kind: 'task', from: dayOf(t.deadline), to: dayOf(t.deadline) }))
    ].sort((a, b) => a.from.localeCompare(b.from));
    draw();
  } catch (error) { body.replaceChildren(failed(error, load)); }
}
const move = (n) => { month = n ? new Date(month.getFullYear(), month.getMonth() + n, 1) : new Date(new Date().getFullYear(), new Date().getMonth(), 1); load(); };

main.replaceChildren(pageHead('Calendar', isStudent ? 'University dates, your own events and task deadlines' : 'University dates and your own events',
  h('button', { class: 'btn primary', type: 'button', onclick: () => eventDialog(BASE, null, load) }, icon('plus', 18), 'Add event')),
h('div', { class: 'stack' }, h('div', { class: 'row between' }, h('div', { class: 'row' }, iconButton('left', 'Previous month', () => move(-1), 20), title, iconButton('right', 'Next month', () => move(1), 20),
  h('button', { class: 'btn sm', type: 'button', onclick: () => move(0) }, 'Today')), segments('View', [['month', 'Month'], ['list', 'List']], view, (v) => { view = v; draw(); })),
h('div', { class: 'legend' }, [['Exams and deadlines', 'exam'], ['Holidays', 'holiday'], isStudent && ['Your tasks', 'task'], ['Other events', '']].filter(Boolean).map(([label, c]) => h('span', { class: 'ev-key' }, h('span', { class: `ev ${c}` }, label)))), body));
await load();
if (isStudent) assistant();
