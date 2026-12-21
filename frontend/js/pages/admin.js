import { h, get, post, put, del, icon, iconButton, shell, pageHead, panel, segments, table, riskChip, typeChip, empty, failed, field, form, dialog, notice, options, toast, attempt, confirmDialog, NAMES, DEPARTMENTS, SEMESTERS, dateRange, plural, dayOf, fmt } from '../core.js';
import { scoreChart } from '../charts.js';
import { eventDialog } from '../eventDialog.js';

const { user, main } = await shell(['admin']);
const can = user.permissions;

// ---------- Overview ----------
async function overview() {
  const [data, trend] = await Promise.all([get('/admin/overview'), get('/admin/trends?days=30')]);
  main.replaceChildren(pageHead('Overview', 'Active students and their current risk', can.exportReports && h('a', { class: 'btn', href: '/api/admin/export/students', download: '' }, icon('download', 18), 'Export CSV')),
    h('div', { class: 'stack' },
      data.unassigned > 0 && notice('medium', `${plural(data.unassigned, 'student')} without a proctor. Nobody is alerted if their risk becomes high.`),
      h('dl', { class: 'stats' }, [['Students', data.students], ['High risk', data.risk.high], ['Medium risk', data.risk.medium], ['Low risk', data.risk.low], ['Proctors', data.proctors], ['Upcoming shared events', data.upcomingEvents]].map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v)))),
      h('div', { class: 'duo' }, panel('Average score', 'Across active students, last 30 days', null, trend.length ? scoreChart(trend, { label: 'Average score' }) : empty('No scores yet', 'Scores appear once students join.')),
        h('section', { class: 'panel flush' }, h('header', null, h('h2', null, 'Departments')), data.departments.length ? table([{ label: 'Department' }, { label: 'Students', class: 'right' }, { label: 'High', class: 'right' }, { label: 'Medium', class: 'right' }, { label: 'Low', class: 'right' }],
          data.departments.map((d) => h('tr', null, h('td', { style: { fontWeight: 600 } }, d.department), [d.total, d.high, d.medium, d.low].map((v) => h('td', { class: 'right' }, v))))) : empty('No students yet', 'Add a student or share your invite code.')))));
}

// ---------- Users ----------
let role = 'student';
async function users() {
  const body = h('section', { class: 'panel flush' });
  let list = [];
  let proctors = [];
  let search = '';

  const fields = (kind, u = {}) => [
    h('div', { class: 'cols' }, field('Full name', 'name', { value: u.name, maxLength: 80, autocomplete: 'off' }), field('Email', 'email', { type: 'email', value: u.email, autocomplete: 'off' }),
      field(kind === 'admin' ? 'Department (optional)' : 'Department', 'department', { options: kind === 'admin' ? [['', 'None'], ...DEPARTMENTS] : DEPARTMENTS, value: u.department ?? (kind === 'admin' ? '' : undefined), required: kind !== 'admin' }),
      kind === 'student' && [field('Roll number', 'rollNumber', { value: u.rollNumber }), field('Semester', 'semester', { options: SEMESTERS, value: u.semester }), field('Joining year', 'batch', { value: u.batch, pattern: '20[0-9]{2}', placeholder: '2024' }),
        field('Proctor', 'assignedProctor', { options: [['', 'Not assigned'], ...proctors.map((p) => [p.id, p.name])], value: u.assignedProctor || '', required: false })],
      kind === 'proctor' && field('Proctor ID', 'proctorId', { value: u.proctorId }),
      kind === 'admin' && field('Level', 'adminLevel', { options: options('limited', 'department', 'super'), value: u.adminLevel }))
  ];
  const clean = (kind, v) => ({ ...v, ...(kind === 'student' && { assignedProctor: v.assignedProctor || null }) });
  const password = (label) => field(label, 'password', { type: 'password', minLength: 10, autocomplete: 'new-password', hint: 'At least 10 characters. Share it privately; they can change it after signing in.' });

  const add = () => dialog(`Add ${NAMES[role].toLowerCase()}`, (close) => form({ submit: 'Create account', cancel: close, onsubmit: async (v) => {
    await post('/admin/users', { ...clean(role, v), role }); close(); toast('Account created'); load();
  } }, fields(role), password('Temporary password')));
  const edit = (u) => dialog(`Edit ${u.name}`, (close) => h('div', { class: 'stack' }, form({ submit: 'Save changes', cancel: close, onsubmit: async (v) => {
    await put(`/admin/users/${u.id}`, clean(u.role, v)); close(); toast('Changes saved'); load();
  } }, fields(u.role, u)), u.id !== user.id && h('div', { class: 'stack', style: { borderTop: '1px solid var(--line)', paddingTop: '18px', gap: '14px' } }, h('h3', null, 'Reset password'),
    form({ submit: 'Set new password', onsubmit: async (v) => { await put(`/admin/users/${u.id}/password`, v); close(); toast('Password reset. They are signed out everywhere.'); } }, password('New password')))));

  const draw = () => {
    const shown = list.filter((u) => `${u.name} ${u.email} ${u.rollNumber || ''} ${u.proctorId || ''}`.toLowerCase().includes(search));
    const proctorName = (id) => proctors.find((p) => p.id === id)?.name;
    const extra = { student: 'Proctor', proctor: 'Students', admin: 'Level' }[role];
    body.replaceChildren(shown.length ? table([{ label: 'Name' }, { label: 'Department', class: 'hide-sm' }, { label: extra, class: 'hide-sm' }, { label: 'Status' }, { class: 'right' }], shown.map((u) => h('tr', null,
      h('td', null, h('div', { style: { fontWeight: 600 } }, u.name), h('div', { class: 'small muted' }, [u.rollNumber || u.proctorId, u.email].filter(Boolean).join(', '))), h('td', { class: 'hide-sm' }, u.department || 'None'),
      h('td', { class: 'hide-sm' }, role === 'student' ? proctorName(u.assignedProctor) || h('span', { class: 'muted' }, 'Not assigned') : role === 'proctor' ? students.filter((s) => s.assignedProctor === u.id).length : NAMES[u.adminLevel]),
      h('td', null, h('span', { class: `chip plain ${u.isActive ? 'low' : ''}` }, u.isActive ? 'Active' : 'Inactive')),
      h('td', null, h('div', { class: 'actions' }, iconButton('edit', `Edit ${u.name}`, () => edit(u)), u.id !== user.id && [
        h('button', { class: 'btn quiet sm', type: 'button', onclick: attempt(async () => { await put(`/admin/users/${u.id}/status`, { isActive: !u.isActive }); toast(u.isActive ? `${u.name} can no longer sign in` : `${u.name} can sign in again`); load(); }) }, u.isActive ? 'Deactivate' : 'Activate'),
        iconButton('trash', `Delete ${u.name}`, attempt(async () => {
          if (!(await confirmDialog(`Delete ${u.name}?`, 'Their account and all of their data are removed for good. To block sign-in but keep the data, deactivate them instead.', 'Delete account', 'DELETE'))) return;
          await del(`/admin/users/${u.id}`); toast('Account deleted'); load();
        }))])))))
      : empty(search ? 'No one matches' : `No ${NAMES[role].toLowerCase()}s yet`, search ? 'Try a different search.' : 'Accounts you create appear here.'));
  };
  let students = [];
  async function load() {
    try {
      const all = await get('/admin/users');
      students = all.filter((u) => u.role === 'student');
      proctors = all.filter((u) => u.role === 'proctor');
      list = all.filter((u) => u.role === role);
      addButton.hidden = role === 'admin' && !can.manageAdmins;
      draw();
    } catch (error) { body.replaceChildren(failed(error, load)); }
  }
  const addButton = h('button', { class: 'btn primary', type: 'button', onclick: add }, icon('plus', 18), 'Add account');
  main.replaceChildren(pageHead('Users', 'Students can also join with your invite code', addButton), h('div', { class: 'stack' }, h('div', { class: 'row between' },
    segments('Role', [['student', 'Students'], ['proctor', 'Proctors'], ['admin', 'Admins']], role, (v) => { role = v; load(); }),
    h('input', { class: 'input', type: 'search', placeholder: 'Search by name, email or ID', 'aria-label': 'Search users', style: { maxWidth: '280px' }, oninput: (e) => { search = e.target.value.toLowerCase(); draw(); } })), body));
  await load();
}

// ---------- Shared calendar ----------
const importDialog = (done) => dialog('Import academic calendar', (close) => {
  const slot = h('div');
  const pick = () => slot.replaceChildren(form({ submit: 'Read PDF', cancel: close, onsubmit: async (_, el) => {
    const data = new FormData();
    data.append('calendar', el.querySelector('input[type=file]').files[0]);
    review(await post('/admin/calendar/upload', data));
  } }, h('p', null, 'Upload your university\'s academic calendar. Scanned pages work too, but can take up to a minute. You check the dates before anything is saved.'), field('PDF file', 'file', { type: 'file', accept: '.pdf' })));
  const review = ({ events, unread, usedOcr }) => {
    const boxes = events.map((e, i) => h('input', { type: 'checkbox', checked: true, 'aria-label': `Include ${e.title}`, value: i }));
    slot.replaceChildren(h('div', { class: 'stack' }, usedOcr && notice('medium', 'This PDF was scanned, so the text was read from images. Check each title and date carefully.'),
      unread.length > 0 && notice('medium', `No title could be read for ${unread.map((d) => fmt(d)).join(', ')}. Add ${unread.length === 1 ? 'it' : 'them'} by hand after this import.`),
      table([{ sr: 'Include' }, { label: 'Title' }, { label: 'Dates' }, { label: 'Type' }], events.map((e, i) => h('tr', null, h('td', null, boxes[i]), h('td', null, e.title), h('td', null, dateRange(e.startDate, e.endDate)), h('td', null, typeChip(e.type))))),
      form({ submit: 'Add selected events', cancel: pick, onsubmit: async () => {
        const chosen = events.filter((_, i) => boxes[i].checked);
        if (!chosen.length) throw new Error('Select at least one event');
        const { count } = await post('/admin/calendar/bulk', { events: chosen });
        close(); toast(`${plural(count, 'event')} added`); done();
      } })));
  };
  pick();
  return slot;
}, { large: true });

async function calendar() {
  let period = 'upcoming';
  let events = [];
  const body = h('section', { class: 'panel flush' });
  const clear = h('button', { class: 'btn danger sm', type: 'button', onclick: attempt(async () => {
    if (!(await confirmDialog('Remove every shared event?', `All ${plural(events.length, 'shared event')}, past and upcoming, will be removed for everyone. Personal events are not affected.`, 'Remove all', 'DELETE ALL'))) return;
    const { count } = await del('/admin/calendar', { confirm: 'DELETE ALL' }); toast(`${plural(count, 'event')} removed`); await load();
  }) }, 'Remove all');
  const draw = () => {
    const today = dayOf(new Date());
    const shown = events.filter((e) => (dayOf(e.endDate) >= today) === (period === 'upcoming'));
    if (period === 'past') shown.reverse();
    clear.hidden = !events.length;
    body.replaceChildren(shown.length ? table([{ label: 'Event' }, { label: 'Dates' }, { label: 'Type', class: 'hide-sm' }, { class: 'right' }], shown.map((e) => h('tr', null, h('td', null, h('div', { style: { fontWeight: 600 } }, e.title), e.venue && h('div', { class: 'small muted' }, e.venue)),
      h('td', null, dateRange(e.startDate, e.endDate)), h('td', { class: 'hide-sm' }, typeChip(e.type)), h('td', null, h('div', { class: 'actions' }, iconButton('edit', `Edit ${e.title}`, () => eventDialog('/admin/calendar', e, load)), iconButton('trash', `Delete ${e.title}`, attempt(async () => {
        if (!(await confirmDialog('Delete this event?', `"${e.title}" will be removed for everyone.`, 'Delete event'))) return;
        await del(`/admin/calendar/${e._id}`); toast('Event deleted'); await load();
      })))))))
      : empty(period === 'upcoming' ? 'No upcoming events' : 'No past events', 'Add an event or import your academic calendar.'));
  };
  async function load() { try { events = await get('/admin/calendar'); draw(); } catch (error) { body.replaceChildren(failed(error, load)); } }
  main.replaceChildren(pageHead('University calendar', 'Everyone sees these dates, and exams and deadlines affect scores', h('button', { class: 'btn', type: 'button', onclick: () => importDialog(load) }, icon('upload', 18), 'Import PDF'),
    h('button', { class: 'btn primary', type: 'button', onclick: () => eventDialog('/admin/calendar', null, load) }, icon('plus', 18), 'Add event')),
  h('div', { class: 'stack' }, h('div', { class: 'row between' }, segments('Period', [['upcoming', 'Upcoming'], ['past', 'Past']], period, (v) => { period = v; draw(); }), clear), body));
  await load();
}

const route = async () => {
  const view = { '#users': can.manageUsers && users, '#calendar': calendar }[location.hash] || overview;
  try { await view(); } catch (error) { main.replaceChildren(failed(error, route)); }
};
addEventListener('hashchange', route);
await route();
