// Shared building blocks: DOM, API, dialogs, formatting and the page shell.

// ---------- DOM ----------
// Text always goes in as text nodes, so user content can never become markup.
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'style') Object.assign(el.style, value);
    else if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key in el && key !== 'list' && key !== 'form') el[key] = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat(3).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

const ICONS = {
  home: 'M3 11 12 3.5 21 11v9a1 1 0 0 1-1 1h-5v-6.5H9V21H4a1 1 0 0 1-1-1z',
  tasks: 'M4 6.5l1.5 1.5L8 5M4 13.5 5.5 15 8 12M4 20.5h.01M12 6.5h8M12 13.5h8M12 20.5h8',
  calendar: 'M4 6h16v14H4zM4 10.5h16M8 3.5V7M16 3.5V7',
  grades: 'M4 20.5h16M7 20.5V13M12 20.5V5M17 20.5V9.5',
  users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.5c2.2.8 3.5 2.8 3.5 5.5',
  user: 'M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5c0-4 3.3-6.5 7.5-6.5s7.5 2.5 7.5 6.5',
  bell: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15zM10 21h4',
  plus: 'M12 5v14M5 12h14', close: 'M6 6l12 12M18 6 6 18', check: 'M5 12.5l4.5 4.5L19 7.5',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4', trash: 'M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10.5 11v5.5M13.5 11v5.5',
  left: 'M14.5 6 8.5 12l6 6', right: 'M9.5 6l6 6-6 6', upload: 'M12 16V4.5M7.5 9 12 4.5 16.5 9M4.5 16v4h15v-4',
  download: 'M12 4.5V16M7.5 11.5 12 16l4.5-4.5M4.5 16v4h15v-4', chat: 'M4 5h16v11.5H11L6.5 20v-3.5H4z',
  low: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8.5 12.3l2.4 2.4 4.6-5', medium: 'M12 4 2.8 20h18.4zM12 10v4.5M12 17.3v.1',
  high: 'M8.3 3h7.4L21 8.3v7.4L15.7 21H8.3L3 15.7V8.3zM12 7.5v5.5M12 16.3v.1', info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5.5M12 7.6v.1',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z', out: 'M14 4.5h5.5v15H14M10 8l-4 4 4 4M6 12h9', key: 'M15 13a4.5 4.5 0 1 0-4.3-3.2L4 16.5V20h3.5v-2.5H10V15l1.8-1.8c1 .5 2 .8 3.2-.2zM16 8v.1'
};
export function icon(name, size = 20) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor',
    'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}
export const iconButton = (name, label, onclick, size = 18) =>
  h('button', { class: 'icon-btn', type: 'button', title: label, 'aria-label': label, onclick }, icon(name, size));

// ---------- API ----------
export async function api(method, path, body) {
  const isForm = body instanceof FormData;
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method, credentials: 'same-origin',
      headers: { 'X-Requested-With': 'BondBeyond', ...(body && !isForm && { 'Content-Type': 'application/json' }) },
      body: body ? (isForm ? body : JSON.stringify(body)) : undefined
    });
  } catch {
    throw new Error('Could not reach the server. Check your connection and try again.');
  }
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && location.pathname !== '/login') {
    location.replace('/login?expired=1');
    return new Promise(() => {});
  }
  if (!response.ok) throw Object.assign(new Error(data.error || 'Something went wrong. Please try again.'), { status: response.status, data });
  return data;
}
export const get = (path) => api('GET', path);
export const post = (path, body = {}) => api('POST', path, body);
export const put = (path, body = {}) => api('PUT', path, body);
export const del = (path, body) => api('DELETE', path, body);

// ---------- Formatting ----------
const pad = (n) => String(n).padStart(2, '0');
export const dayOf = (value) => { const d = new Date(value); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
// "2026-03-15" is a calendar day, not an instant, so it is read as local time.
export const asDate = (value) => new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value);
export const fmt = (value, options = { day: 'numeric', month: 'short', year: 'numeric' }) => asDate(value).toLocaleDateString('en-GB', options);
export const shortDate = (value) => fmt(value, { day: 'numeric', month: 'short' });
export const dateRange = (from, to) => (dayOf(asDate(from)) === dayOf(asDate(to)) ? fmt(from) : `${shortDate(from)} – ${fmt(to)}`);
export const localInput = (value) => { const d = new Date(value); return `${dayOf(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const daysUntil = (value) => Math.round((asDate(dayOf(asDate(value))) - asDate(dayOf(new Date()))) / 86400000);
export function relativeDay(value) {
  const n = daysUntil(value);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  return n > 0 ? `In ${n} days` : `${-n} days ago`;
}
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const NAMES = {
  exam: 'Exam', project: 'Project', assignment: 'Assignment', quiz: 'Quiz', placement: 'Placement prep', hackathon: 'Hackathon', other: 'Other',
  holiday: 'Holiday', event: 'Event', registration: 'Registration', deadline: 'Deadline', academic: 'Academic date', institutional: 'Institutional', personal: 'Personal',
  cat1: 'CAT 1', cat2: 'CAT 2', 'mid-term': 'Mid-term', final: 'Final (FAT)', 'course-project': 'Course project',
  suggestion: 'Suggestion', warning: 'Concern', counseling: 'Counselling referral', 'task-reschedule': 'Reschedule work',
  student: 'Student', proctor: 'Proctor', admin: 'Admin', super: 'Super admin', department: 'Department admin', limited: 'Calendar admin',
  high: 'High', medium: 'Medium', low: 'Low', pending: 'Waiting for reply', acknowledged: 'Acknowledged', resolved: 'Resolved'
};
export const options = (...keys) => keys.map((k) => [k, NAMES[k] || k]);
export const DEPARTMENTS = [['CSE', 'Computer Science (CSE)'], ['ECE', 'Electronics and Communication (ECE)'], ['EEE', 'Electrical and Electronics (EEE)'],
  ['MECH', 'Mechanical (MECH)'], ['CIVIL', 'Civil (CIVIL)'], ['IT', 'Information Technology (IT)'], ['OTHER', 'Other']];
export const SEMESTERS = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => [n, `Semester ${n}`]);

export const riskChip = (risk, label = `${NAMES[risk]} risk`) => h('span', { class: `chip ${risk}` }, icon(risk, 15), label);
export const typeChip = (type) => h('span', { class: 'chip plain' }, NAMES[type] || type);
export const empty = (title, text, action) => h('div', { class: 'empty' }, h('strong', null, title), text, action && h('div', null, action));
export const notice = (level, ...content) => h('div', { class: `notice ${level}`, role: level === 'high' ? 'alert' : null },
  icon(['low', 'medium', 'high'].includes(level) ? level : 'info'), h('div', null, ...content));
export const panel = (title, subtitle, action, ...body) => h('section', { class: 'panel' },
  h('header', null, h('div', null, h('h2', null, title), subtitle && h('p', null, subtitle)), action), ...body);
export function table(columns, rows) {
  return h('div', { class: 'table-wrap' }, h('table', null,
    h('thead', null, h('tr', null, columns.map((c) => h('th', { class: c.class, scope: 'col' }, c.label || h('span', { class: 'sr' }, c.sr || 'Actions'))))),
    h('tbody', null, rows)));
}
export function segments(label, items, current, onpick) {
  const buttons = items.map(([value, text]) => h('button', { type: 'button', 'aria-pressed': String(value === current), onclick: () => {
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(items[i][0] === value)));
    onpick(value);
  } }, text));
  return h('div', { class: 'seg', role: 'group', 'aria-label': label }, buttons);
}

// ---------- Forms ----------
let fieldId = 0;
export function field(label, name, { type = 'text', options: choices, value, hint, ...rest } = {}) {
  fieldId += 1;
  const id = `f${fieldId}`;
  const shared = { id, name, class: 'input', required: true, 'aria-describedby': hint && `${id}h`, ...rest };
  let control;
  if (choices) {
    control = h('select', shared, choices.map(([v, text]) => h('option', { value: v }, text)));
    if (value !== undefined && value !== null) control.value = value;
  } else if (type === 'textarea') control = h('textarea', { ...shared, value: value ?? '' });
  else control = h('input', { ...shared, type, value: value ?? '' });
  if (type === 'password') {
    const toggle = h('button', { type: 'button', 'aria-label': 'Show password', onclick: () => {
      const show = control.type === 'password';
      control.type = show ? 'text' : 'password';
      toggle.textContent = show ? 'Hide' : 'Show';
      toggle.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    } }, 'Show');
    return h('div', { class: 'field' }, h('label', { htmlFor: id }, label), h('div', { class: 'reveal' }, control, toggle), hint && h('span', { class: 'hint', id: `${id}h` }, hint));
  }
  return h('div', { class: 'field' }, h('label', { htmlFor: id }, label), control, hint && h('span', { class: 'hint', id: `${id}h` }, hint));
}

// Runs an async action from a button: disables it, and shows any error next to the form.
export function form({ submit, onsubmit, cancel, ...props }, ...fields) {
  const error = h('div', { hidden: true });
  const button = h('button', { class: 'btn primary', type: 'submit' }, submit);
  const el = h('form', { class: 'form', ...props, onsubmit: async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    button.disabled = true;
    error.hidden = true;
    try {
      const values = Object.fromEntries([...new FormData(el)].filter(([, v]) => v !== '' || props.keepEmpty));
      await onsubmit(values, el);
    } catch (problem) {
      error.replaceChildren(notice('high', problem.message));
      error.hidden = false;
      error.scrollIntoView({ block: 'nearest' });
    } finally {
      button.disabled = false;
    }
  } }, ...fields, error, h('div', { class: 'dialog-foot', style: { marginTop: '4px' } }, cancel && h('button', { class: 'btn', type: 'button', onclick: cancel }, 'Cancel'), button));
  return el;
}

// ---------- Feedback ----------
export function toast(message) {
  let holder = document.querySelector('.toasts');
  if (!holder) document.body.append(holder = h('div', { class: 'toasts', role: 'status' }));
  const item = h('div', { class: 'toast' }, message);
  holder.append(item);
  setTimeout(() => item.remove(), 4500);
}
export const attempt = (work) => async (...args) => {
  try { await work(...args); } catch (error) { toast(error.message); }
};

export function dialog(title, build, { large = false, onclose } = {}) {
  const box = h('dialog', { class: large ? 'large' : '', 'aria-label': title });
  const close = () => box.close();
  box.append(h('div', { class: 'dialog-head' }, h('h2', null, title), iconButton('close', 'Close', close)), h('div', { class: 'dialog-body' }, build(close)));
  box.addEventListener('close', () => { box.remove(); onclose?.(); });
  box.addEventListener('mousedown', (event) => { if (event.target === box) close(); });
  document.body.append(box);
  box.showModal();
  box.querySelector('.dialog-body input:not([type=file]), .dialog-body select, .dialog-body textarea')?.focus();
  return close;
}

// Asks before anything destructive. Resolves to true only when the person confirms.
export const confirmDialog = (title, text, action, phrase) => new Promise((resolve) => {
  let answer = false;
  dialog(title, (close) => {
    const input = phrase && h('input', { class: 'input', 'aria-label': `Type ${phrase} to confirm`, oninput: () => { button.disabled = input.value !== phrase; } });
    const button = h('button', { class: 'btn danger', type: 'button', disabled: Boolean(phrase), onclick: () => { answer = true; close(); } }, action);
    return h('div', null, h('p', null, text), phrase && h('div', { class: 'field', style: { marginTop: '16px' } }, h('span', { class: 'label' }, `Type ${phrase} to confirm`), input),
      h('div', { class: 'dialog-foot' }, h('button', { class: 'btn', type: 'button', onclick: close }, 'Cancel'), button));
  }, { onclose: () => resolve(answer) });
});

// ---------- Shell ----------
export const brand = (href = '/') => h('a', { class: 'brand', href }, h('img', { src: '/favicon.svg', width: 28, height: 28, alt: '' }), 'Bond Beyond');
export const HOME = { student: '/student', proctor: '/proctor', admin: '/admin' };
const NAV = {
  student: [['/student', 'Dashboard', 'home'], ['/tasks', 'Tasks', 'tasks'], ['/calendar', 'Calendar', 'calendar'], ['/grades', 'Grades', 'grades']],
  proctor: [['/proctor', 'Students', 'users'], ['/calendar', 'Calendar', 'calendar']],
  admin: [['/admin', 'Overview', 'home'], ['/admin#users', 'Users', 'users', 'manageUsers'], ['/admin#calendar', 'Calendar', 'calendar']]
};

function notifications() {
  const badge = h('span', { class: 'badge', hidden: true });
  const button = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Notifications', 'aria-expanded': 'false' }, icon('bell'), badge);
  let data = { items: [], unread: 0 };
  let pop = null;
  const load = async () => {
    try { data = await get('/notifications'); } catch { return; }
    badge.hidden = !data.unread;
    badge.textContent = data.unread > 9 ? '9+' : data.unread;
    button.setAttribute('aria-label', data.unread ? `Notifications, ${data.unread} unread` : 'Notifications');
  };
  const close = () => { pop?.remove(); pop = null; button.setAttribute('aria-expanded', 'false'); };
  button.addEventListener('click', async (event) => {
    event.stopPropagation();
    if (pop) { close(); return; }
    await load();
    const box = button.getBoundingClientRect();
    const width = Math.min(360, innerWidth - 24);
    const below = box.top < innerHeight / 2;
    pop = h('div', { class: 'pop', role: 'dialog', 'aria-label': 'Notifications', onclick: (e) => e.stopPropagation(),
      style: { left: `${Math.max(12, Math.min(box.left, innerWidth - width - 12))}px`, ...(below ? { top: `${box.bottom + 8}px` } : { bottom: `${innerHeight - box.top + 8}px` }) } },
    h('h2', null, 'Notifications'),
    data.items.length ? h('ul', null, data.items.map((n) => h('li', null, h('strong', null, n.title), n.body && h('div', null, n.body),
      h('div', { class: 'small muted' }, `${relativeDay(n.createdAt)}, ${new Date(n.createdAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`))))
      : empty('Nothing new', 'Alerts and messages appear here.'));
    document.body.append(pop);
    button.setAttribute('aria-expanded', 'true');
    if (data.unread) { await post('/notifications/read').catch(() => {}); badge.hidden = true; }
  });
  document.addEventListener('click', close);
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape') close(); });
  load();
  setInterval(() => { if (!document.hidden) load(); }, 60000);
  return button;
}

function toggleTheme() {
  const dark = document.documentElement.dataset.theme ? document.documentElement.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = dark ? 'light' : 'dark';
  try { localStorage.setItem('bb-theme', document.documentElement.dataset.theme); } catch { /* storage blocked */ }
}
export const signOut = attempt(async () => { await post('/auth/logout'); location.replace('/login'); });

// Checks who is signed in, draws the frame and returns the user and the page container.
export async function shell(roles) {
  const { user } = await get('/auth/me');
  if (!roles.includes(user.role)) { location.replace(HOME[user.role]); return new Promise(() => {}); }
  const links = NAV[user.role].filter(([, , , permission]) => !permission || user.permissions[permission])
    .map(([href, label, name]) => h('a', { href }, icon(name), label));
  const account = h('a', { href: '/account' }, icon('user'), 'Account');
  const mark = () => {
    const here = location.pathname + (location.pathname === '/admin' ? location.hash : '');
    for (const a of [...links, account]) {
      if (a.getAttribute('href') === here) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    }
  };
  mark();
  addEventListener('hashchange', mark);

  const small = matchMedia('(max-width: 860px)').matches;
  const bell = notifications();
  const tools = h('div', { class: 'row', style: { gap: '0' } }, bell, iconButton('moon', 'Switch light or dark theme', toggleTheme, 20), iconButton('out', 'Sign out', signOut, 20));
  const topbar = h('header', { class: 'topbar' }, brand(HOME[user.role]));
  const foot = h('div', { class: 'side-foot' }, h('div', { class: 'who' }, h('span', { class: 'avatar' }, user.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()),
    h('div', { class: 'grow' }, h('div', { class: 'clip', style: { fontWeight: 600 } }, user.name), h('div', { class: 'small muted' }, NAMES[user.adminLevel] || NAMES[user.role]))));
  const place = (isSmall) => (isSmall ? topbar : foot).append(tools);
  place(small);
  matchMedia('(max-width: 860px)').addEventListener('change', (e) => place(e.matches));

  const main = h('main', { class: 'main', id: 'main' });
  document.body.replaceChildren(h('div', { class: 'shell' }, topbar,
    h('aside', { class: 'side' }, brand(HOME[user.role]), h('nav', { class: 'nav', 'aria-label': 'Main' }, links, account), foot), main));
  return { user, main };
}
export const pageHead = (title, subtitle, ...actions) => h('div', { class: 'page-head' }, h('div', null, h('h1', null, title), subtitle && h('p', null, subtitle)), h('div', { class: 'row' }, actions));
export const failed = (error, retry) => h('div', { class: 'panel' }, empty('This could not be loaded', error.message, h('button', { class: 'btn', type: 'button', onclick: retry }, 'Try again')));
