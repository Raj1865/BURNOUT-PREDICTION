import { h, get, put, del, icon, iconButton, shell, pageHead, segments, table, typeChip, riskChip, empty, failed, toast, attempt, confirmDialog, fmt, relativeDay } from '../core.js';
import { taskDialog } from '../taskDialog.js';
import { assistant } from '../assistant.js';

const { main } = await shell(['student']);
let tasks = [];
let view = 'open';
const body = h('section', { class: 'panel flush' });
const late = (t) => !t.completed && new Date(t.deadline) < new Date();
const VIEWS = {
  open: ['Open', (t) => !t.completed, 'No open tasks', 'Add your next deadline to keep your score accurate.'],
  late: ['Overdue', late, 'Nothing overdue', 'Every past deadline is ticked off.'],
  done: ['Completed', (t) => t.completed, 'Nothing completed yet', 'Tasks you tick off are kept here.']
};

function draw() {
  const [, filter, title, text] = VIEWS[view];
  const list = tasks.filter(filter);
  if (view === 'done') list.reverse();
  body.replaceChildren(list.length ? table([{ sr: 'Done' }, { label: 'Task' }, { label: 'Type', class: 'hide-sm' }, { label: 'Due', class: 'hide-sm' }, { label: 'Effort', class: 'right hide-sm' }, { class: 'right' }], list.map((t) =>
    h('tr', { class: t.completed ? 'done' : '' },
      h('td', { style: { width: '56px' } }, h('button', { class: 'check', type: 'button', 'aria-pressed': String(t.completed), 'aria-label': `${t.completed ? 'Reopen' : 'Complete'} ${t.title}`, onclick: attempt(async () => {
        const { score } = await put(`/tasks/${t._id}`, { completed: !t.completed });
        toast(`${t.completed ? 'Task reopened' : 'Task completed'}. Your score is ${score}.`);
        await load();
      }) }, icon('check', 14))),
      h('td', null, h('div', { class: 'title', style: { fontWeight: 600 } }, t.title), h('div', { class: 'small muted' }, t.subject),
        h('div', { class: 'small only-sm' }, `${fmt(t.deadline, { weekday: 'short', day: 'numeric', month: 'short' })}, ${late(t) ? 'overdue' : relativeDay(t.deadline).toLowerCase()}`)),
      h('td', { class: 'hide-sm' }, typeChip(t.type)),
      h('td', { class: 'hide-sm' }, h('div', null, fmt(t.deadline, { weekday: 'short', day: 'numeric', month: 'short' })), late(t) ? riskChip('high', 'Overdue') : h('div', { class: 'small muted' }, relativeDay(t.deadline))),
      h('td', { class: 'right hide-sm' }, `${t.estimatedEffort}h`),
      h('td', null, h('div', { class: 'actions' }, iconButton('edit', `Edit ${t.title}`, () => taskDialog(t, load)), iconButton('trash', `Delete ${t.title}`, attempt(async () => {
        if (!(await confirmDialog('Delete this task?', `"${t.title}" will be removed for good.`, 'Delete task'))) return;
        await del(`/tasks/${t._id}`);
        toast('Task deleted');
        await load();
      })))))))
    : empty(title, text));
}
async function load() {
  try { tasks = await get('/tasks'); draw(); } catch (error) { body.replaceChildren(failed(error, load)); }
}
main.replaceChildren(pageHead('Tasks', 'Everything with a deadline', h('button', { class: 'btn primary', type: 'button', onclick: () => taskDialog(null, load) }, icon('plus', 18), 'Add task')),
  h('div', { class: 'stack' }, h('div', null, segments('Show', Object.entries(VIEWS).map(([k, [label]]) => [k, label]), view, (v) => { view = v; draw(); })), body));
await load();
assistant();
