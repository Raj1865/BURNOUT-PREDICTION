import { h, get, post, field, form, brand, notice, HOME, DEPARTMENTS, SEMESTERS } from '../core.js';

const slot = h('div');
document.body.replaceChildren(h('main', { class: 'gate' },
  h('div', { class: 'gate-form' }, brand(), slot),
  h('section', { class: 'gate-side', 'aria-label': 'What Bond Beyond does' },
    h('h2', null, 'See a hard week coming before it arrives.'),
    h('ol', null, [
      ['Add your deadlines, events and marks', 'Import grades from a spreadsheet, or enter them by hand.'],
      ['Get one score and the reasons behind it', 'Crowded weeks, sudden spikes, missed rest and falling marks each count.'],
      ['Look up to three weeks ahead', 'Your score is projected from the work already on your calendar.']
    ].map(([title, text]) => h('li', null, h('b', null, title), h('span', null, text)))))));

const enter = (user) => location.replace(HOME[user.role]);
const show = (...content) => slot.replaceChildren(...content.filter(Boolean));
const link = (text, onclick) => h('button', { class: 'btn quiet', type: 'button', onclick }, text);
let setup = { needsOwner: false, registrationOpen: false };

function signIn() {
  document.title = 'Sign in · Bond Beyond';
  show(h('h1', null, 'Sign in'), h('p', { class: 'muted' }, 'Welcome back. Use your email and password.'),
    new URLSearchParams(location.search).has('expired') && h('div', { style: { marginTop: '18px' } }, notice('info', 'Please sign in to continue.')),
    form({ submit: 'Sign in', onsubmit: async (v) => enter((await post('/auth/login', v)).user) },
      field('Email', 'email', { type: 'email', autocomplete: 'username' }), field('Password', 'password', { type: 'password', autocomplete: 'current-password' })),
    h('p', { class: 'hint', style: { marginTop: '18px' } }, 'Forgot your password? Ask your administrator to reset it.'),
    setup.registrationOpen && h('p', { style: { marginTop: '6px' } }, 'Have an invite code? ', link('Create an account', signUp)));
}

function signUp() {
  const owner = setup.needsOwner;
  document.title = `${owner ? 'Set up' : 'Create account'} · Bond Beyond`;
  show(h('h1', null, owner ? 'Set up Bond Beyond' : 'Create your student account'),
    h('p', { class: 'muted' }, owner ? 'The first account owns this app and can add everyone else.' : 'You need an invite code from the person who runs this app.'),
    form({ submit: owner ? 'Create owner account' : 'Create account', onsubmit: async (v) => enter((await post('/auth/register', v)).user) },
      field('Invite code', 'inviteCode', { autocomplete: 'off' }),
      field('Full name', 'name', { autocomplete: 'name', maxLength: 80 }),
      field('Email', 'email', { type: 'email', autocomplete: 'username' }),
      field('Password', 'password', { type: 'password', autocomplete: 'new-password', minLength: 10, hint: 'At least 10 characters' }),
      !owner && h('div', { class: 'cols' },
        field('Roll number', 'rollNumber', { placeholder: '24BCE1234' }), field('Department', 'department', { options: DEPARTMENTS }),
        field('Semester', 'semester', { options: SEMESTERS }), field('Joining year', 'batch', { inputMode: 'numeric', pattern: '20[0-9]{2}', placeholder: '2024' }))),
    !owner && h('p', { style: { marginTop: '18px' } }, 'Already have an account? ', link('Sign in', signIn)));
}

(async () => {
  try {
    const known = await fetch('/api/auth/me', { credentials: 'same-origin' });
    if (known.ok) { enter((await known.json()).user); return; }
    setup = await get('/auth/setup');
  } catch { /* the form reports connection problems when used */ }
  if (setup.needsOwner && setup.registrationOpen) signUp(); else signIn();
})();
