import { h, get, post, put, icon, shell, pageHead, panel, segments, table, riskChip, typeChip, empty, failed, field, form, options, toast, attempt, NAMES, fmt, relativeDay, plural } from '../core.js';
import { riskPanel, factorList, aboutThem } from '../risk.js';
import { scoreChart } from '../charts.js';

const { main } = await shell(['proctor']);
let filter = 'all';
let search = '';

async function list() {
  const students = await get('/proctor/students');
  const body = h('section', { class: 'panel flush' });
  const count = (risk) => students.filter((s) => s.risk === risk).length;
  const draw = () => {
    const shown = students.filter((s) => (filter === 'all' || s.risk === filter) && `${s.name} ${s.rollNumber} ${s.email}`.toLowerCase().includes(search));
    body.replaceChildren(shown.length ? table([{ label: 'Student' }, { label: 'Risk' }, { label: 'Score', class: 'right' }, { label: 'Main reasons', class: 'hide-sm' }, { label: 'Messages', class: 'hide-sm' }], shown.map((s) =>
      h('tr', { class: 'link', onclick: () => { location.hash = s.id; } }, h('td', { style: { minWidth: '210px' } }, h('button', { class: 'linkish', type: 'button' }, s.name), h('div', { class: 'small muted' }, `${s.rollNumber || 'No roll number'}, ${s.department}, semester ${s.semester}`)),
        h('td', null, riskChip(s.risk, NAMES[s.risk])), h('td', { class: 'right' }, s.score), h('td', { class: 'small muted hide-sm' }, aboutThem(s.reasons.slice(0, 2).join('. ')) || 'No concerns'),
        h('td', { class: 'small muted hide-sm' }, s.pendingMessages ? `${s.pendingMessages} waiting` : ''))))
      : empty(students.length ? 'No students match' : 'No students assigned yet', students.length ? 'Try another filter or search.' : 'An administrator assigns students to you.'));
  };
  draw();
  main.replaceChildren(pageHead('Your students', students.length ? `${plural(students.length, 'student')}, highest score first` : null), h('div', { class: 'stack' },
    count('high') > 0 && h('div', { class: 'notice high' }, icon('high'), h('div', null, `${plural(count('high'), 'student')} at high risk. Reach out today if you can.`)),
    h('div', { class: 'row between' }, segments('Risk', [['all', 'All'], ['high', `High (${count('high')})`], ['medium', `Medium (${count('medium')})`], ['low', `Low (${count('low')})`]], filter, (v) => { filter = v; draw(); }),
      h('input', { class: 'input', type: 'search', placeholder: 'Search by name or roll number', 'aria-label': 'Search students', value: search, style: { maxWidth: '280px' }, oninput: (e) => { search = e.target.value.toLowerCase(); draw(); } })), body));
}

async function detail(id) {
  const data = await get(`/proctor/students/${id}`);
  const { student } = data;
  const messages = data.interventions.length ? h('ul', { class: 'steps' }, data.interventions.map((m) => h('li', null,
    h('div', { class: 'row' }, typeChip(m.type), h('span', { class: 'small muted' }, `${relativeDay(m.createdAt)} · ${NAMES[m.status]}`)), h('p', { style: { marginTop: '6px', whiteSpace: 'pre-line' } }, m.message),
    m.studentResponse && h('p', { class: 'muted', style: { marginTop: '6px' } }, `Reply: ${m.studentResponse}`),
    m.status === 'acknowledged' && h('button', { class: 'btn sm', type: 'button', style: { marginTop: '10px' }, onclick: attempt(async () => { await put(`/proctor/interventions/${m._id}`, { status: 'resolved' }); toast('Marked as resolved'); route(); }) }, 'Mark as resolved'))))
    : empty('No messages yet', 'Messages you send appear here with the reply.');
  main.replaceChildren(h('button', { class: 'btn quiet sm', type: 'button', style: { marginBottom: '10px', marginLeft: '-10px' }, onclick: () => { location.hash = ''; } }, icon('left', 16), 'All students'),
    pageHead(student.name, `${student.rollNumber || 'No roll number'}, ${student.department}, semester ${student.semester}`, h('a', { class: 'btn', href: `mailto:${student.email}` }, 'Email student')),
    h('div', { class: 'stack' }, riskPanel(data),
      h('div', { class: 'duo' }, panel('What makes up the score', null, null, factorList(data.factors.map((f) => ({ ...f, detail: aboutThem(f.detail) })))),
        h('div', { class: 'stack' }, panel('Send a message', 'The student sees this on their dashboard.', null, form({ submit: 'Send message', onsubmit: async (v) => { await post('/proctor/interventions', { ...v, studentId: id }); toast('Message sent'); route(); } },
          field('Type', 'type', { options: options('suggestion', 'warning', 'counseling', 'task-reschedule', 'other') }), field('Message', 'message', { type: 'textarea', maxLength: 1000 }))),
        panel('Messages', null, null, messages))),
      h('div', { class: 'duo' }, panel('Score history', null, null, scoreChart(data.history)), panel('Recent results', null, null, data.grades.length
        ? h('ul', { class: 'list' }, data.grades.map((g) => h('li', null, h('div', { class: 'grow' }, h('div', { style: { fontWeight: 600 } }, g.subject), h('div', { class: 'small muted' }, `${NAMES[g.examType]}, ${fmt(g.date)}`)), h('span', { class: 'num' }, `${Math.round(g.percentage)}%`))))
        : empty('No results recorded', 'The student has not added any grades.')))));
  scrollTo(0, 0);
}
const route = async () => {
  const id = location.hash.slice(1);
  try { await (id ? detail(id) : list()); } catch (error) { main.replaceChildren(failed(error, route)); }
};
addEventListener('hashchange', route);
await route();
