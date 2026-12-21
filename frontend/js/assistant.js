import { h, icon, iconButton, post } from './core.js';

// Turns simple "- " lists and paragraphs into elements. Everything stays text.
function format(text) {
  const out = [];
  for (const raw of text.replace(/\*\*|__|^#+\s*/gm, '').replace(/\*(\S[^*\n]*?)\*/g, '$1').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const item = line.match(/^(?:[-*•]|\d+[.)])\s+(.*)/);
    if (!item) out.push(h('p', null, line));
    else if (out.at(-1)?.tagName === 'UL') out.at(-1).append(h('li', null, item[1]));
    else out.push(h('ul', null, h('li', null, item[1])));
  }
  return out;
}

export function assistant() {
  const history = [];
  const log = h('div', { class: 'chat-log', 'aria-live': 'polite' });
  const input = h('textarea', { class: 'input', 'aria-label': 'Message', placeholder: 'Ask about your week', maxLength: 1500, onkeydown: (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
  } });
  const button = h('button', { class: 'btn primary', type: 'submit' }, 'Send');
  const add = (content, kind = '') => { const el = h('div', { class: `msg ${kind}` }, content); log.append(el); log.scrollTop = log.scrollHeight; return el; };
  const prompts = h('div', { class: 'prompts' }, ['What should I start with today?', 'Plan my next seven days', 'How do I revise for an exam in three days?']
    .map((q) => h('button', { class: 'btn sm', type: 'button', onclick: () => { input.value = q; send(); } }, q)));
  add(h('p', null, 'I can see your tasks, events and recent marks. What would help right now?'));
  log.append(prompts);

  let busy = false;
  async function send() {
    const message = input.value.trim();
    if (!message || busy) return;
    busy = true;
    button.disabled = true;
    prompts.remove();
    input.value = '';
    add(message, 'me');
    const waiting = add('Thinking…', 'muted');
    try {
      const { reply } = await post('/me/chat', { message, history: history.slice(-12) });
      history.push({ role: 'user', content: message }, { role: 'assistant', content: reply });
      waiting.remove();
      add(format(reply));
    } catch (error) {
      waiting.remove();
      add(error.message, 'error');
      input.value = message;
    }
    busy = false;
    button.disabled = false;
    input.focus();
  }

  const toggle = (open) => { chat.hidden = !open; launcher.hidden = open; chat.style.display = open ? '' : 'none'; (open ? input : launcher).focus(); };
  const launcher = h('button', { class: 'btn primary ask', type: 'button', onclick: () => toggle(true) }, icon('chat', 20), h('span', null, 'Ask the assistant'));
  const chat = h('section', { class: 'chat', 'aria-label': 'Study assistant', hidden: true, style: { display: 'none' }, onkeydown: (e) => { if (e.key === 'Escape') toggle(false); } },
    h('header', null, h('div', null, h('h2', null, 'Study assistant'), h('div', { class: 'small muted' }, 'AI answers can be wrong. Not medical advice.')), iconButton('close', 'Close assistant', () => toggle(false))),
    log, h('form', { onsubmit: (e) => { e.preventDefault(); send(); } }, input, button));
  document.body.append(launcher, chat);
}
