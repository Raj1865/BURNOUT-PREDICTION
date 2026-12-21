import { h, put, shell, pageHead, panel, field, form, toast, SEMESTERS, NAMES, icon, signOut } from '../core.js';

const { user, main } = await shell(['student', 'proctor', 'admin']);
const isStudent = user.role === 'student';
const facts = [['Email', user.email], ['Role', NAMES[user.adminLevel] || NAMES[user.role]], ['Department', user.department], ['Roll number', user.rollNumber], ['Proctor ID', user.proctorId],
  isStudent && ['Proctor', user.proctor ? `${user.proctor.name} (${user.proctor.email})` : 'Not assigned yet']].filter((f) => f && f[1]);

main.replaceChildren(pageHead('Account', null, h('button', { class: 'btn', type: 'button', onclick: signOut }, icon('out', 18), 'Sign out')), h('div', { class: 'duo' },
  panel('Your details', null, null, h('dl', { class: 'form', style: { marginBottom: '20px', gap: '10px' } }, facts.map(([k, v]) => h('div', null, h('dt', { class: 'small muted' }, k), h('dd', null, v)))),
    form({ submit: 'Save details', onsubmit: async (v) => { await put('/auth/profile', v); toast('Details saved'); } }, field('Full name', 'name', { value: user.name, maxLength: 80, autocomplete: 'name' }),
      isStudent && h('div', { class: 'cols' }, field('Semester', 'semester', { options: SEMESTERS, value: user.semester }), field('Joining year', 'batch', { value: user.batch, pattern: '20[0-9]{2}' })))),
  panel('Change password', 'This signs you out on every other device.', null, form({ submit: 'Change password', onsubmit: async (v, el) => {
    if (v.newPassword !== v.again) throw new Error('The new passwords do not match');
    await put('/auth/password', { currentPassword: v.currentPassword, newPassword: v.newPassword });
    el.reset();
    toast('Password changed');
  } }, h('input', { type: 'text', name: 'u', autocomplete: 'username', value: user.email, hidden: true, readOnly: true }),
  field('Current password', 'currentPassword', { type: 'password', autocomplete: 'current-password' }),
  field('New password', 'newPassword', { type: 'password', autocomplete: 'new-password', minLength: 10, hint: 'At least 10 characters' }), field('New password again', 'again', { type: 'password', autocomplete: 'new-password' })))));
